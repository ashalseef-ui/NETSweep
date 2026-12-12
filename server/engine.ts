import { EventEmitter } from 'node:events';
import os from 'node:os';
import type {
  DeviceEvent,
  DeviceService,
  DeviceType,
  DiscoveryEvidence,
  NeighborSnapshot,
  NetworkInfo,
  SubnetRecord,
  WireDevice,
  WireScanResult,
} from './types.ts';
import { LedgerStore } from './store.ts';
import {
  discoverWanIpStun,
  enumerateScanTargets,
  inspectHostNetwork,
  pingHostLive,
  queryMdns,
  queryNbns,
  querySsdp,
  readArpTable,
  reverseDnsLookup,
  scanTcpPortsLive,
  sendWakeOnLanPacket,
} from './netenv.ts';
import { isRandomizedMac, lookupVendor } from './oui.ts';
import { buildAutoSubnets, enumerateCidrTargets, ipMatchesCidr, parseCidr } from './subnets.ts';
import { collectLiveNeighbors } from './neighbors.ts';

export interface ScanSnapshot {
  scanId: string;
  type: 'quick' | 'full';
  progress: number;
  scanned: number;
  total: number;
  found: number;
  done: boolean;
  error?: string;
  result?: WireScanResult;
}

class ScanJob extends EventEmitter {
  public snapshot: ScanSnapshot;

  constructor(scanId: string, type: 'quick' | 'full', total: number) {
    super();
    this.snapshot = {
      scanId,
      type,
      progress: 0,
      scanned: 0,
      total,
      found: 0,
      done: false,
    };
  }

  public update(patch: Partial<ScanSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.emit('change', this.snapshot);
  }
}

function inferDeviceType(
  ip: string,
  gateway: string,
  localIp: string,
  vendor: string,
  hostname: string,
  evidence: DiscoveryEvidence[],
  services: DeviceService[]
): DeviceType {
  if (ip === localIp) return 'Computer';
  if (gateway && ip === gateway) return 'Router';

  const v = vendor.toLowerCase();
  const h = hostname.toLowerCase();
  const evText = evidence.map(e => `${e.key}:${e.value}`).join(' ').toLowerCase();
  const openPorts = new Set(services.filter(s => s.status === 'Open').map(s => s.port));

  if (openPorts.has(631) || openPorts.has(9100) || evText.includes('_ipp') || v.includes('hp inc') || v.includes('brother') || v.includes('epson') || v.includes('canon')) {
    return 'Printer';
  }
  if (openPorts.has(554) || v.includes('reolink') || v.includes('hikvision') || h.includes('cam')) {
    return 'Camera';
  }
  if (v.includes('ubiquiti') || v.includes('netgear') || v.includes('tp-link') || v.includes('mikrotik') || v.includes('cisco') || v.includes('d-link')) {
    return 'Network Device';
  }
  if (v.includes('synology') || v.includes('qnap') || v.includes('raspberry') || h.includes('nas') || h.includes('srv')) {
    return 'Server';
  }
  if (evText.includes('mediarenderer') || evText.includes('googlecast') || openPorts.has(8008) || v.includes('roku') || v.includes('lg electronics')) {
    return 'TV';
  }
  if (v.includes('nintendo')) return 'Game Console';
  if (v.includes('sonos') || v.includes('signify') || v.includes('ecobee') || v.includes('espressif') || v.includes('nest') || v.includes('wyze') || v.includes('ring')) {
    return 'IoT';
  }
  if (h.includes('iphone') || h.includes('pixel') || h.includes('galaxy') || h.includes('xiaomi') || v.includes('xiaomi')) {
    return 'Phone';
  }
  if (h.includes('ipad') || h.includes('tab')) {
    return 'Tablet';
  }
  if (openPorts.has(3389) || openPorts.has(445) || openPorts.has(22) || v.includes('dell') || v.includes('lenovo') || v.includes('apple')) {
    return 'Computer';
  }
  return 'Unknown';
}

export class NetworkEngine {
  private scans = new Map<string, ScanJob>();
  private activeScanId: string | null = null;
  private publicIp: string | undefined = undefined;
  private lastStunCheck = 0;
  private pingHistory: number[] = [];
  private schedulerTimer: NodeJS.Timeout | null = null;

  constructor(public readonly store: LedgerStore) {
    this.configureScheduler();
  }

  public configureScheduler(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    const settings = this.store.getSettings();
    if (!settings.autoDiscovery || settings.scanInterval === 'manual') return;

    const intervalMap: Record<string, number> = {
      '1m': 60_000,
      '5m': 300_000,
      '15m': 900_000,
      '1h': 3_600_000,
    };
    const ms = intervalMap[settings.scanInterval] || 300_000;
    this.schedulerTimer = setInterval(() => {
      if (!this.activeScanId) {
        this.startScan('quick');
      }
    }, ms);
  }

  public async getNetworkInfo(): Promise<NetworkInfo> {
    const detected = await inspectHostNetwork();

    // Refresh STUN WAN IP at most once every 5 minutes
    if (Date.now() - this.lastStunCheck > 300_000) {
      this.lastStunCheck = Date.now();
      const wan = await discoverWanIpStun(1200);
      if (wan) this.publicIp = wan;
    }

    // Real gateway ping measurement
    let currentMs = 0;
    let packetLossPercent = 0;
    if (detected.gateway) {
      const p = await pingHostLive(detected.gateway, 500);
      if (p.success) {
        currentMs = p.latencyMs;
        this.pingHistory.push(currentMs);
        if (this.pingHistory.length > 20) this.pingHistory.shift();
      } else {
        packetLossPercent = 100;
      }
    }

    const avgMs =
      this.pingHistory.length > 0
        ? Math.round(this.pingHistory.reduce((a, b) => a + b, 0) / this.pingHistory.length)
        : 0;
    const peakMs = this.pingHistory.length > 0 ? Math.max(...this.pingHistory) : 0;

    const devices = this.store.getDevices();
    const activeAddresses = devices.filter(d => d.status === 'online').length;

    return {
      networkName: detected.networkName,
      ssid: detected.ssid,
      interfaceName: detected.interfaceName,
      interfaceType: detected.interfaceType,
      gateway: detected.gateway || '—',
      subnet: detected.subnet,
      dns: detected.dns,
      localIp: detected.localIp,
      publicIp: this.publicIp,
      broadcast: detected.broadcast || '—',
      netmask: detected.netmask,
      totalAddresses: detected.totalAddresses,
      activeAddresses,
      status: detected.primaryInterface ? 'Connected' : 'Disconnected',
      pingStats: {
        currentMs,
        avgMs,
        peakMs,
        packetLossPercent,
        history: [...this.pingHistory],
      },
      interfaces: detected.interfaces,
    };
  }

  public getScan(id: string): ScanJob | undefined {
    return this.scans.get(id);
  }

  private autoScanTimestamps = new Map<string, string>();
  private lastConflictKey = '';

  public async getSubnets(): Promise<SubnetRecord[]> {
    const detected = await inspectHostNetwork();
    const auto = buildAutoSubnets(detected.interfaces).map(s => ({
      ...s,
      lastScannedAt: this.autoScanTimestamps.get(s.id),
    }));
    const custom = this.store.getCustomSubnets().filter(c => !auto.some(a => a.cidr === c.cidr));
    const all = [...auto, ...custom];
    const devices = this.store.getDevices();

    return all.map(sub => {
      const matching = devices.filter(d => ipMatchesCidr(d.ip, sub.cidr));
      const onlineCount = matching.filter(d => d.status === 'online').length;
      const total = Math.max(1, sub.totalHosts);
      return {
        ...sub,
        deviceCount: matching.length,
        onlineCount,
        utilizationPercent: Math.min(100, Math.round((matching.length / total) * 100)),
      };
    });
  }

  public async getNeighbors(): Promise<NeighborSnapshot> {
    const detected = await inspectHostNetwork();
    const snap = await collectLiveNeighbors(this.store.getDevices(), detected.gateway);
    if (snap.conflicts.length > 0) {
      const key = snap.conflicts.map(c => `${c.ip}:${c.macs.join(',')}`).join('|');
      if (key !== this.lastConflictKey) {
        this.lastConflictKey = key;
        for (const c of snap.conflicts) {
          this.store.addEvent({
            id: `evt-nbr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: snap.observedAt,
            type: 'neighbor_conflict',
            title: 'ARP / Neighbor conflict detected',
            ip: c.ip,
            mac: c.macs[0],
            details: c.reason,
          });
        }
      }
    }
    return snap;
  }

  public startScan(type: 'quick' | 'full' = 'quick', target = 'active'): { scanId: string; alreadyRunning: boolean } {
    if (this.activeScanId) {
      const existing = this.scans.get(this.activeScanId);
      if (existing && !existing.snapshot.done) {
        return { scanId: this.activeScanId, alreadyRunning: true };
      }
    }

    const scanId = `scan-${Date.now()}`;
    const job = new ScanJob(scanId, type, 254);
    this.scans.set(scanId, job);
    this.activeScanId = scanId;

    this.runLiveScan(job, target).catch(err => {
      job.update({
        done: true,
        error: err instanceof Error ? err.message : 'Live network scan failed',
      });
      this.activeScanId = null;
    });

    return { scanId, alreadyRunning: false };
  }

  private async runLiveScan(job: ScanJob, target = 'active'): Promise<void> {
    const startedAt = Date.now();
    const netInfo = await inspectHostNetwork();
    const allSubnets = await this.getSubnets();

    // Resolve target subnets/CIDRs cleanly without throttling
    const resolvedSubnets: SubnetRecord[] = [];
    if (target === 'all') {
      resolvedSubnets.push(...allSubnets.filter(s => s.scanEnabled));
    } else if (target && target !== 'active') {
      const byId = allSubnets.find(s => s.id === target || s.cidr === target);
      if (byId) {
        resolvedSubnets.push(byId);
      } else {
        const parsed = parseCidr(target);
        resolvedSubnets.push({
          id: `adhoc-${parsed.cidr}`,
          name: parsed.cidr,
          cidr: parsed.cidr,
          source: 'custom',
          scanEnabled: true,
          totalHosts: parsed.totalHosts,
        });
      }
    }

    let targets: string[] = [];
    let scopeCidrs: string[] = [];
    if (resolvedSubnets.length > 0) {
      const seenIps = new Set<string>();
      for (const sub of resolvedSubnets) {
        scopeCidrs.push(sub.cidr);
        const ips =
          sub.source === 'auto' && sub.cidr === netInfo.subnet && netInfo.netmask === '255.255.255.255'
            ? enumerateScanTargets(netInfo.localIp, netInfo.netmask)
            : enumerateCidrTargets(sub.cidr);
        for (const ip of ips) {
          if (!seenIps.has(ip)) {
            seenIps.add(ip);
            targets.push(ip);
          }
        }
      }
    } else {
      targets = enumerateScanTargets(netInfo.localIp, netInfo.netmask);
      scopeCidrs = [netInfo.subnet];
    }

    const total = targets.length;
    job.update({ total, scanned: 0, found: 0, progress: 0 });

    if (total === 0) {
      throw new Error('No active IPv4 subnet targets found to scan.');
    }

    // Start multicast discovery listeners in parallel
    const mdnsPromise = queryMdns(job.snapshot.type === 'full' ? 1100 : 700);
    const ssdpPromise = querySsdp(job.snapshot.type === 'full' ? 1100 : 700);

    const aliveHosts = new Map<string, number>(); // ip -> latencyMs
    // Unthrottled high-concurrency probing (no artificial sleep/congestion throttling)
    const concurrency = 64;
    let scanned = 0;

    // Include local host itself immediately
    aliveHosts.set(netInfo.localIp, 1);

    // Concurrent batched live ping sweep across the detected subnet
    for (let i = 0; i < targets.length; i += concurrency) {
      const batch = targets.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batch.map(async ip => {
          if (ip === netInfo.localIp) {
            return { ip, success: true, latencyMs: 1 };
          }
          const res = await pingHostLive(ip, job.snapshot.type === 'full' ? 500 : 320);
          return { ip, ...res };
        })
      );

      for (const r of batchResults) {
        if (r.success) {
          aliveHosts.set(r.ip, r.latencyMs);
        }
      }

      scanned = Math.min(total, i + batch.length);
      const progress = Math.min(92, Math.round((scanned / total) * 92));
      job.update({
        scanned,
        found: aliveHosts.size,
        progress,
      });
    }

    // Read real OS ARP/neighbor cache + multicast responses
    const [arpTable, mdnsMap, ssdpMap] = await Promise.all([
      readArpTable(),
      mdnsPromise,
      ssdpPromise,
    ]);

    // Merge any hosts seen in ARP/mDNS/SSDP that are inside our subnet even if ICMP was firewalled
    const targetSet = new Set(targets);
    for (const [ip] of arpTable) {
      if (targetSet.has(ip) && !aliveHosts.has(ip)) {
        // Verify via quick TCP knock or trust fresh ARP entry
        aliveHosts.set(ip, 5);
      }
    }

    const now = new Date().toISOString();
    const discoveredDevices: WireDevice[] = [];

    // Enrich each live host with rDNS, NBNS (on full scan), MAC, OUI vendor, and ports (on full scan)
    const liveIps = Array.from(aliveHosts.keys()).sort((a, b) => {
      const pa = a.split('.').map(Number);
      const pb = b.split('.').map(Number);
      for (let i = 0; i < 4; i++) {
        if (pa[i] !== pb[i]) return pa[i] - pb[i];
      }
      return 0;
    });

    await Promise.all(
      liveIps.map(async ip => {
        const latencyMs = aliveHosts.get(ip) ?? 1;
        const isSelf = ip === netInfo.localIp;
        const mac = isSelf
          ? netInfo.primaryInterface?.mac || '00:00:00:00:00:00'
          : arpTable.get(ip) || '—';
        const hasRealMac = mac !== '—' && mac !== '00:00:00:00:00:00';
        const vendor = hasRealMac ? lookupVendor(mac) : isSelf ? 'This Device' : 'Unknown Vendor';
        const randomized = hasRealMac ? isRandomizedMac(mac) : false;

        const evidence: DiscoveryEvidence[] = [
          ...(mdnsMap.get(ip) || []),
          ...(ssdpMap.get(ip) || []),
        ];

        const [rdns, nbnsEv, openServices] = await Promise.all([
          isSelf ? Promise.resolve(os.hostname()) : reverseDnsLookup(ip),
          job.snapshot.type === 'full' && !isSelf ? queryNbns(ip, mac !== '—' ? mac : undefined, 350) : Promise.resolve([]),
          job.snapshot.type === 'full' ? scanTcpPortsLive(ip) : Promise.resolve([]),
        ]);

        evidence.push(...nbnsEv);

        const mdnsHost = evidence.find(e => e.source === 'mDNS' && e.key === 'hostname')?.value;
        const nbnsHost = evidence.find(e => e.source === 'NBNS' && e.key === 'hostname')?.value;
        const hostname = mdnsHost || nbnsHost || rdns || '';

        const displayName = isSelf
          ? `${os.hostname()} (This Device)`
          : hostname
          ? hostname.replace(/\.local$/i, '')
          : ip === netInfo.gateway
          ? `Gateway (${ip})`
          : vendor !== 'Unknown Vendor' && vendor !== 'Private / Randomized MAC'
          ? `${vendor.split(/[ ,]/)[0]} (${ip.split('.').pop()})`
          : ip;

        const inferredType = inferDeviceType(
          ip,
          netInfo.gateway,
          netInfo.localIp,
          vendor,
          hostname,
          evidence,
          openServices
        );

        const stableId =
          mac && mac !== '—' && mac !== '00:00:00:00:00:00'
            ? `dev-${mac.replaceAll(':', '').toLowerCase()}`
            : `dev-${ip.replaceAll('.', '-')}`;

        const matchingSubnet =
          allSubnets.find(s => ipMatchesCidr(ip, s.cidr)) ||
          resolvedSubnets.find(s => ipMatchesCidr(ip, s.cidr));

        discoveredDevices.push({
          id: stableId,
          name: displayName,
          hostname: hostname || ip,
          ip,
          mac,
          vendor,
          type: inferredType,
          status: 'online',
          isRandomizedMac: randomized,
          trustStatus: isSelf || (netInfo.gateway && ip === netInfo.gateway) ? 'known' : 'unknown',
          firstSeen: now,
          lastSeen: now,
          latencyMs,
          os: isSelf ? `${os.type()} ${os.release()}` : undefined,
          subnetId: matchingSubnet?.id,
          subnetCidr: matchingSubnet?.cidr || netInfo.subnet,
          vlanId: matchingSubnet?.vlanId,
          services: openServices,
          evidence,
          history: [
            {
              id: `h-disc-${Date.now()}-${ip}`,
              timestamp: now,
              type: 'discovered',
              description: `Discovered on ${matchingSubnet?.cidr || netInfo.subnet} (${latencyMs}ms)`,
            },
          ],
        });
      })
    );

    const { newCount } = this.store.upsertDiscoveredDevices(
      discoveredDevices,
      true,
      target === 'all' ? undefined : scopeCidrs
    );
    const durationMs = Date.now() - startedAt;
    const finishedAt = new Date().toISOString();

    for (const sub of resolvedSubnets) {
      if (sub.source === 'custom') {
        this.store.updateCustomSubnet(sub.id, { lastScannedAt: finishedAt });
      } else {
        this.autoScanTimestamps.set(sub.id, finishedAt);
      }
    }
    if (resolvedSubnets.length === 0) {
      const primarySub = allSubnets.find(s => s.cidr === netInfo.subnet);
      if (primarySub) this.autoScanTimestamps.set(primarySub.id, finishedAt);
    }

    const targetLabel =
      target === 'all'
        ? `${resolvedSubnets.length} enabled subnets`
        : resolvedSubnets[0]?.cidr || netInfo.subnet;

    this.store.incrementScanCount();
    this.store.addEvent({
      id: `evt-scan-${Date.now()}`,
      timestamp: finishedAt,
      type: 'scan',
      title: `${job.snapshot.type === 'quick' ? 'Quick' : 'Full'} live scan completed`,
      details: `${total} addresses surveyed on ${targetLabel} · ${discoveredDevices.length} hosts responding`,
    });

    const result: WireScanResult = {
      scanId: job.snapshot.scanId,
      type: job.snapshot.type,
      target: targetLabel,
      scannedAddresses: total,
      totalAddresses: total,
      devicesFound: discoveredDevices.length,
      newDevices: newCount,
      errors: 0,
      durationMs,
      timestamp: finishedAt,
    };

    this.activeScanId = null;
    job.update({
      progress: 100,
      scanned: total,
      found: discoveredDevices.length,
      done: true,
      result,
    });
  }

  public async ping(ip: string): Promise<{ success: boolean; latencyMs: number }> {
    return pingHostLive(ip, 1000);
  }

  public async wakeOnLan(mac: string): Promise<{ success: boolean; message: string }> {
    const netInfo = await inspectHostNetwork();
    return sendWakeOnLanPacket(mac, netInfo.broadcast || '255.255.255.255');
  }

  public async scanDevicePorts(id: string): Promise<DeviceService[]> {
    const dev = this.store.getDevice(id);
    if (!dev) throw new Error(`Device ${id} not found`);
    if (dev.status === 'offline') return [];
    const services = await scanTcpPortsLive(dev.ip);
    this.store.updateDeviceServices(id, services);
    return services;
  }

  public getHistory(id: string): DeviceEvent[] {
    return this.store.getDevice(id)?.history || [];
  }
}

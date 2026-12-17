import { EventEmitter } from 'node:events';
import os from 'node:os';
import type {
  AuthInspectRequest,
  AuthInspectResult,
  DeviceEvent,
  DeviceService,
  DeviceType,
  DiscoveryEvidence,
  EngineCapabilities,
  NeighborSnapshot,
  NetworkInfo,
  SnmpPollSnapshot,
  SnmpTargetRecord,
  SubnetRecord,
  WireDevice,
  WireScanResult,
} from './types.ts';
import { LedgerStore } from './store.ts';
import {
  PORT_SCAN_CONCURRENCY,
  SAFE_TCP_PORTS,
  discoverWanIpStun,
  enumerateLocalSliceCidr,
  enumerateScanTargets,
  fetchSsdpHardwareDetails,
  inspectHostNetwork,
  pingHostLive,
  probeHostZeroSubprocess,
  queryMdns,
  queryNbns,
  querySsdp,
  readArpTable,
  reverseDnsLookup,
  scanTcpPortsLive,
  sendWakeOnLanPacket,
} from './netenv.ts';
import type { ScanProfile } from './types.ts';
import { isRandomizedMac, lookupVendor } from './oui.ts';
import { buildAutoSubnets, enumerateCidrTargets, ipMatchesCidr, parseCidr } from './subnets.ts';
import { collectLiveNeighbors } from './neighbors.ts';
import { grabServiceBanners } from './banners.ts';
import { pollSnmpSwitches, probeSnmpDeviceDetails } from './snmp.ts';
import { detectNmapCapability, runNmapWorkerScan, type NmapHostResult } from './nmap.ts';
import { inspectLocalHardware, synthesizeHardwareDetails } from './hardware.ts';
import { probeCameraDeviceDetails } from './camera.ts';
import { inspectSmbFingerprint } from './smb.ts';
import { runAuthenticatedInspection } from './authInspect.ts';

/** Easy-to-adjust concurrency limits & EDR-safe scan profiles */
export const SWEEP_WORKER_CONCURRENCY = 64;
export const ENRICHMENT_HOST_CONCURRENCY = 32;
export { PORT_SCAN_CONCURRENCY };

interface ScanProfileConfig {
  sweepConcurrency: number;
  sweepDelayMs: number;
  shuffleTargets: boolean;
  usePingSubprocessOnLan: boolean;
  fallbackPorts: number[];
  enrichmentConcurrency: number;
  enrichmentDelayMs: number;
  portScanConcurrency: number;
  portScanDelayMs: number;
  useSafePortsOnly: boolean;
  allowRawSmbProbe: boolean;
  allowNmap: boolean;
}

const SCAN_PROFILES: Record<ScanProfile, ScanProfileConfig> = {
  'edr-safe': {
    sweepConcurrency: 8,
    sweepDelayMs: 35,
    shuffleTargets: true,
    usePingSubprocessOnLan: false,
    fallbackPorts: [80, 443],
    enrichmentConcurrency: 4,
    enrichmentDelayMs: 40,
    portScanConcurrency: 3,
    portScanDelayMs: 25,
    useSafePortsOnly: true,
    allowRawSmbProbe: false,
    allowNmap: false,
  },
  balanced: {
    sweepConcurrency: 16,
    sweepDelayMs: 15,
    shuffleTargets: true,
    usePingSubprocessOnLan: false,
    fallbackPorts: [80, 443],
    enrichmentConcurrency: 8,
    enrichmentDelayMs: 15,
    portScanConcurrency: 4,
    portScanDelayMs: 10,
    useSafePortsOnly: false,
    allowRawSmbProbe: true,
    allowNmap: true,
  },
  fast: {
    sweepConcurrency: 64,
    sweepDelayMs: 0,
    shuffleTargets: false,
    usePingSubprocessOnLan: true,
    fallbackPorts: [80, 443, 445, 22],
    enrichmentConcurrency: 32,
    enrichmentDelayMs: 0,
    portScanConcurrency: 8,
    portScanDelayMs: 0,
    useSafePortsOnly: false,
    allowRawSmbProbe: true,
    allowNmap: true,
  },
};

export interface ScanSnapshot {
  scanId: string;
  type: 'quick' | 'full';
  target?: string;
  progress: number;
  scanned: number;
  total: number;
  found: number;
  done: boolean;
  cancelled?: boolean;
  error?: string;
  result?: WireScanResult;
}

class ScanJob extends EventEmitter {
  public snapshot: ScanSnapshot;
  public readonly abortController = new AbortController();
  public cancelled = false;

  constructor(scanId: string, type: 'quick' | 'full', target: string, total: number) {
    super();
    this.snapshot = {
      scanId,
      type,
      target,
      progress: 0,
      scanned: 0,
      total,
      found: 0,
      done: false,
      cancelled: false,
    };
  }

  public update(patch: Partial<ScanSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.emit('change', this.snapshot);
  }

  public cancel(): void {
    if (this.snapshot.done || this.cancelled) return;
    this.cancelled = true;
    this.abortController.abort();
  }
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  workerFn: (item: T, index: number) => Promise<void>,
  shouldStop?: () => boolean,
  delayMs = 0
): Promise<void> {
  if (items.length === 0) return;
  let cursor = 0;
  const count = Math.min(Math.max(1, limit), items.length);
  const workers = Array.from({ length: count }, async () => {
    while (!shouldStop?.()) {
      const idx = cursor++;
      if (idx >= items.length) break;
      await workerFn(items[idx], idx);
      if (delayMs > 0 && !shouldStop?.()) {
        // Add slight jitter to avoid rigid automated burst cadence
        const jitter = Math.round(delayMs * (0.7 + Math.random() * 0.6));
        await new Promise(r => setTimeout(r, jitter));
      }
    }
  });
  await Promise.all(workers);
}

function shuffleCopy<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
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
      this.runScheduledScanTick();
    }, ms);
  }

  /**
   * Executes one scheduled scan tick.
   * Never starts or queues a scheduled scan while any scan (manual or scheduled) is running.
   */
  public runScheduledScanTick(): { started: boolean; skipped: boolean; scanId?: string } {
    if (this.activeScanId) {
      const existing = this.scans.get(this.activeScanId);
      if (existing && !existing.snapshot.done) {
        this.store.addEvent({
          id: `evt-sched-skip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          type: 'scan',
          title: 'Scheduled scan skipped',
          details: 'scheduled scan skipped, previous scan still running',
        });
        return { started: false, skipped: true, scanId: this.activeScanId };
      }
    }

    const { scanId } = this.startScan('quick', 'active');
    return { started: true, skipped: false, scanId };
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

  public getActiveScan(): ScanSnapshot | null {
    if (!this.activeScanId) return null;
    const job = this.scans.get(this.activeScanId);
    if (!job || job.snapshot.done) return null;
    return job.snapshot;
  }

  public cancelScan(scanId?: string): { cancelled: boolean; scanId?: string } {
    const id = scanId || this.activeScanId;
    if (!id) return { cancelled: false };
    const job = this.scans.get(id);
    if (!job || job.snapshot.done) return { cancelled: false, scanId: id };
    job.cancel();
    return { cancelled: true, scanId: id };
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

  public async getCapabilities(): Promise<EngineCapabilities> {
    const nmap = await detectNmapCapability();
    const storageEngine = this.store.getStorageEngine();
    return {
      storageEngine,
      sqliteWal: storageEngine === 'sqlite',
      bannerGrabbing: true,
      snmpLldpCdp: true,
      nmapAvailable: nmap.available,
      nmapVersion: nmap.version,
    };
  }

  public getSnmpSnapshot(): SnmpPollSnapshot {
    return this.store.getSnmpSnapshot();
  }

  public addSnmpTarget(input: {
    id?: string;
    name: string;
    ip: string;
    community: string;
    port?: number;
    enabled?: boolean;
  }): SnmpTargetRecord {
    return this.store.addOrUpdateSnmpTarget(input);
  }

  public removeSnmpTarget(id: string): boolean {
    return this.store.removeSnmpTarget(id);
  }

  public async pollSnmpTargets(): Promise<{
    snapshot: SnmpPollSnapshot;
    reachableSwitches: number;
    enrichedDevices: number;
  }> {
    const targets = this.store.getSnmpTargets();
    const devices = this.store.getDevices();
    const res = await pollSnmpSwitches(targets, devices);
    const enrichedDevices = this.store.saveSnmpPollResults(
      res.updatedTargets,
      res.portMappings,
      res.linkNeighbors,
      res.polledAt
    );

    this.store.addEvent({
      id: `evt-snmp-${Date.now()}`,
      timestamp: res.polledAt,
      type: 'snmp_poll',
      title: 'SNMP / LLDP / CDP switch poll completed',
      details: `${res.reachableCount}/${targets.filter(t => t.enabled).length} switches responded · ${res.portMappings.length} MAC port bindings · ${res.linkNeighbors.length} LLDP/CDP links · ${enrichedDevices} inventory devices enriched`,
    });

    return {
      snapshot: this.store.getSnmpSnapshot(),
      reachableSwitches: res.reachableCount,
      enrichedDevices,
    };
  }

  public startScan(type: 'quick' | 'full' = 'quick', target = 'active'): { scanId: string; alreadyRunning: boolean } {
    if (this.activeScanId) {
      const existing = this.scans.get(this.activeScanId);
      if (existing && !existing.snapshot.done) {
        return { scanId: this.activeScanId, alreadyRunning: true };
      }
    }

    const scanId = `scan-${Date.now()}`;
    const job = new ScanJob(scanId, type, target, 254);
    this.scans.set(scanId, job);
    this.activeScanId = scanId;

    this.runLiveScan(job, target).catch(err => {
      job.update({
        done: true,
        error: err instanceof Error ? err.message : 'Live network scan failed',
      });
      if (this.activeScanId === scanId) {
        this.activeScanId = null;
      }
    });

    return { scanId, alreadyRunning: false };
  }

  private async runLiveScan(job: ScanJob, target = 'active'): Promise<void> {
    const startedAt = Date.now();
    const netInfo = await inspectHostNetwork();
    const allSubnets = await this.getSubnets();
    const autoSubnets = allSubnets.filter(s => s.source === 'auto');

    // Resolve target subnets/CIDRs cleanly (64 concurrent workers, no added delay)
    const resolvedSubnets: SubnetRecord[] = [];
    if (target === 'all') {
      resolvedSubnets.push(...allSubnets.filter(s => s.scanEnabled));
    } else if (target && target !== 'active') {
      const byId = allSubnets.find(s => s.id === target || s.cidr === target);
      if (byId) {
        resolvedSubnets.push(byId);
      } else {
        const parsed = parseCidr(target);
        const matchingAuto = autoSubnets.find(a => a.cidr === parsed.cidr);
        resolvedSubnets.push(
          matchingAuto || {
            id: `adhoc-${parsed.cidr}`,
            name: parsed.cidr,
            cidr: parsed.cidr,
            source: 'custom',
            scanEnabled: true,
            totalHosts: parsed.totalHosts,
          }
        );
      }
    }

    const targets: string[] = [];
    const targetMetaMap = new Map<string, { subnet?: SubnetRecord; isDirectlyAttached: boolean }>();
    const scopeCidrs: string[] = [];
    const scannedSubnetIds = new Set<string>();
    const selectedLocalIfaceIps = new Set<string>();

    if (resolvedSubnets.length > 0) {
      const seenIps = new Set<string>();
      for (const sub of resolvedSubnets) {
        scannedSubnetIds.add(sub.id);
        const isDirect = sub.source === 'auto';

        // Determine actual IP list & exact scanned CIDR slice
        let ips: string[];
        let effectiveSliceCidr = sub.cidr;
        if (isDirect && sub.cidr === netInfo.subnet && netInfo.netmask === '255.255.255.255') {
          ips = enumerateScanTargets(netInfo.localIp, netInfo.netmask);
          effectiveSliceCidr = enumerateLocalSliceCidr(netInfo.localIp, netInfo.netmask);
        } else {
          ips = enumerateCidrTargets(sub.cidr);
        }
        scopeCidrs.push(effectiveSliceCidr);

        if (isDirect) {
          for (const iface of netInfo.interfaces) {
            if (iface.status === 'Connected' && (iface.name === sub.interfaceName || ipMatchesCidr(iface.ip, sub.cidr))) {
              selectedLocalIfaceIps.add(iface.ip);
            }
          }
        }

        for (const ip of ips) {
          if (!seenIps.has(ip)) {
            seenIps.add(ip);
            targets.push(ip);
            targetMetaMap.set(ip, { subnet: sub, isDirectlyAttached: isDirect });
          }
        }
      }
    } else {
      const activeIps = enumerateScanTargets(netInfo.localIp, netInfo.netmask);
      const activeSliceCidr = enumerateLocalSliceCidr(netInfo.localIp, netInfo.netmask);
      scopeCidrs.push(activeSliceCidr);

      const primaryAuto = autoSubnets.find(
        s => s.interfaceName === netInfo.interfaceName || ipMatchesCidr(netInfo.localIp, s.cidr)
      );
      if (primaryAuto) scannedSubnetIds.add(primaryAuto.id);
      if (netInfo.localIp && netInfo.localIp !== '127.0.0.1') {
        selectedLocalIfaceIps.add(netInfo.localIp);
      }

      for (const ip of activeIps) {
        targets.push(ip);
        targetMetaMap.set(ip, { subnet: primaryAuto, isDirectlyAttached: true });
      }
    }

    const total = targets.length;
    job.update({ total, scanned: 0, found: 0, progress: 0 });

    if (total === 0) {
      throw new Error('No active IPv4 subnet targets found to scan.');
    }

    const targetSet = new Set(targets);
    const multicastIfaceList = Array.from(selectedLocalIfaceIps);

    // Send mDNS/SSDP multicast probes explicitly out of each selected local interface only
    const mdnsPromise =
      multicastIfaceList.length > 0
        ? queryMdns(job.snapshot.type === 'full' ? 1100 : 700, multicastIfaceList, job.abortController.signal)
        : Promise.resolve(new Map<string, DiscoveryEvidence[]>());
    const ssdpPromise =
      multicastIfaceList.length > 0
        ? querySsdp(job.snapshot.type === 'full' ? 1100 : 700, multicastIfaceList, job.abortController.signal)
        : Promise.resolve(new Map<string, DiscoveryEvidence[]>());

    const aliveHosts = new Map<string, number | undefined>(); // ip -> measured latencyMs (undefined if unmeasured)
    const nmapMap = new Map<string, NmapHostResult>();
    let scanned = 0;
    let lastEmitAt = 0;

    const settings = this.store.getSettings();
    const activeProfile: ScanProfile = settings.scanProfile || 'edr-safe';
    const profileCfg = SCAN_PROFILES[activeProfile] || SCAN_PROFILES['edr-safe'];

    // Measure local host itself if inside the scanned target slice (never hardcode 1ms)
    const probeTimeoutMs = job.snapshot.type === 'full' ? 500 : 320;
    if (targetSet.has(netInfo.localIp)) {
      const selfPing = profileCfg.usePingSubprocessOnLan
        ? await pingHostLive(netInfo.localIp, 250, job.abortController.signal, profileCfg.fallbackPorts)
        : await probeHostZeroSubprocess(netInfo.localIp, 200, true, job.abortController.signal, profileCfg.fallbackPorts);
      aliveHosts.set(netInfo.localIp, selfPing.success ? selfPing.latencyMs : undefined);
    }

    // Optional host Nmap XML worker (disabled in EDR-Safe mode)
    let usedNmap = false;
    if (settings.useNmapWorker && profileCfg.allowNmap && scopeCidrs.length > 0 && !job.cancelled) {
      const cap = await detectNmapCapability();
      if (cap.available) {
        const nmapHosts = await runNmapWorkerScan(scopeCidrs, job.snapshot.type, job.abortController.signal, activeProfile);
        if (nmapHosts && !job.cancelled) {
          usedNmap = true;
          for (const nh of nmapHosts) {
            if (!targetSet.has(nh.ip)) continue;
            nmapMap.set(nh.ip, nh);
            if (nh.ip !== netInfo.localIp) {
              aliveHosts.set(nh.ip, nh.latencyMs);
            }
          }
          scanned = total;
          job.update({
            scanned,
            found: aliveHosts.size,
            progress: 92,
          });
        }
      }
    }

    // Built-in worker pool respecting active ScanProfile (EDR-safe, Balanced, or Fast)
    if (!usedNmap) {
      const sweepList = profileCfg.shuffleTargets ? shuffleCopy(targets) : targets;
      await runWithConcurrency(
        sweepList,
        profileCfg.sweepConcurrency,
        async ip => {
          if (job.cancelled) return;
          if (ip !== netInfo.localIp) {
            const meta = targetMetaMap.get(ip);
            const isDirect = meta?.isDirectlyAttached ?? false;
            const res =
              isDirect && !profileCfg.usePingSubprocessOnLan
                ? await probeHostZeroSubprocess(ip, probeTimeoutMs, true, job.abortController.signal, profileCfg.fallbackPorts)
                : await pingHostLive(ip, probeTimeoutMs, job.abortController.signal, profileCfg.fallbackPorts);
            if (res.success) {
              aliveHosts.set(ip, res.latencyMs);
            }
          }
          scanned += 1;
          const nowTs = Date.now();
          if (scanned === total || nowTs - lastEmitAt >= 60) {
            lastEmitAt = nowTs;
            const progress = Math.min(92, Math.round((scanned / total) * 92));
            job.update({
              scanned,
              found: aliveHosts.size,
              progress,
            });
          }
        },
        () => job.cancelled,
        profileCfg.sweepDelayMs
      );
    }

    // Allow kernel ARP replies from zero-subprocess probes to settle briefly before reading ARP table
    if (!profileCfg.usePingSubprocessOnLan && !job.cancelled) {
      await new Promise(r => setTimeout(r, 120));
    }

    // Read real OS ARP/neighbor cache + multicast responses
    const [arpTable, mdnsMap, ssdpMap] = await Promise.all([
      readArpTable(),
      mdnsPromise,
      ssdpPromise,
    ]);

    // Merge ARP-cached hosts ONLY if they belong to a directly attached local L2 subnet.
    // Routed/VLAN CIDRs never assume ARP can reveal ICMP-blocking hosts (TCP probe handles those).
    if (!job.cancelled) {
      for (const [ip] of arpTable) {
        const meta = targetMetaMap.get(ip);
        if (meta?.isDirectlyAttached && targetSet.has(ip) && !aliveHosts.has(ip)) {
          aliveHosts.set(ip, undefined);
        }
      }
    }

    const now = new Date().toISOString();
    const discoveredDevices: WireDevice[] = [];
    const localIpSet = new Set(
      netInfo.interfaces.filter(i => i.status === 'Connected').map(i => i.ip).concat(netInfo.localIp)
    );

    const liveIps = Array.from(aliveHosts.keys()).sort((a, b) => {
      const pa = a.split('.').map(Number);
      const pb = b.split('.').map(Number);
      for (let i = 0; i < 4; i++) {
        if (pa[i] !== pb[i]) return pa[i] - pb[i];
      }
      return 0;
    });

    if (job.cancelled) {
      // Build partial device records quickly without blocking on port scans or deep enrichment
      for (const ip of liveIps) {
        const meta = targetMetaMap.get(ip);
        const isDirectlyAttached = meta?.isDirectlyAttached ?? false;
        const isRouted = !isDirectlyAttached;
        const isSelf = localIpSet.has(ip);
        const mac = isSelf
          ? netInfo.primaryInterface?.mac || '00:00:00:00:00:00'
          : isDirectlyAttached
          ? arpTable.get(ip) || '—'
          : '—';
        const hasRealMac = !isRouted && mac !== '—' && mac !== '00:00:00:00:00:00';
        const vendor = hasRealMac ? lookupVendor(mac) : isSelf ? 'This Device' : 'Unknown Vendor';
        const matchingSubnet =
          meta?.subnet ||
          allSubnets.find(s => ipMatchesCidr(ip, s.cidr)) ||
          resolvedSubnets.find(s => ipMatchesCidr(ip, s.cidr));

        const stableId = isRouted
          ? `dev-routed-${(matchingSubnet?.id || 'net').replace(/[^a-zA-Z0-9-]/g, '')}-${ip.replaceAll('.', '-')}`
          : hasRealMac
          ? `dev-${mac.replaceAll(':', '').toLowerCase()}`
          : `dev-${ip.replaceAll('.', '-')}`;

        discoveredDevices.push({
          id: stableId,
          name: isSelf ? `${os.hostname()} (This Device)` : ip,
          hostname: isSelf ? os.hostname() : ip,
          ip,
          mac,
          vendor,
          type: isSelf ? 'Computer' : 'Unknown',
          status: 'online',
          isRandomizedMac: hasRealMac ? isRandomizedMac(mac) : false,
          isLocalHost: isSelf,
          isRouted,
          trustStatus: isSelf || (netInfo.gateway && ip === netInfo.gateway) ? 'known' : 'unknown',
          firstSeen: now,
          lastSeen: now,
          latencyMs: aliveHosts.get(ip),
          os: isSelf ? `${os.type()} ${os.release()}` : undefined,
          subnetId: matchingSubnet?.id,
          subnetCidr: matchingSubnet?.cidr || scopeCidrs[0] || netInfo.subnet,
          vlanId: matchingSubnet?.vlanId,
          services: [],
          evidence: [],
          history: [
            {
              id: `h-disc-${Date.now()}-${ip}`,
              timestamp: now,
              type: 'discovered',
              description: `Discovered on ${matchingSubnet?.cidr || scopeCidrs[0] || netInfo.subnet} (partial scan)`,
            },
          ],
        });
      }

      // Cancelled scans NEVER mark any existing devices offline
      const { newCount } = this.store.upsertDiscoveredDevices(discoveredDevices, false);
      const durationMs = Date.now() - startedAt;
      const finishedAt = new Date().toISOString();
      const targetLabel =
        target === 'all'
          ? `${resolvedSubnets.length} enabled subnets`
          : resolvedSubnets[0]?.cidr || scopeCidrs[0] || netInfo.subnet;

      this.store.addEvent({
        id: `evt-scan-cancel-${Date.now()}`,
        timestamp: finishedAt,
        type: 'scan',
        title: 'scan cancelled',
        details: `Scan cancelled at ${scanned}/${total} addresses on ${targetLabel} · ${discoveredDevices.length} partial hosts saved`,
      });

      const result: WireScanResult = {
        scanId: job.snapshot.scanId,
        type: job.snapshot.type,
        target: targetLabel,
        scannedAddresses: scanned,
        totalAddresses: total,
        devicesFound: discoveredDevices.length,
        newDevices: newCount,
        errors: 0,
        durationMs,
        timestamp: finishedAt,
        cancelled: true,
      };

      if (this.activeScanId === job.snapshot.scanId) {
        this.activeScanId = null;
      }
      job.update({
        progress: Math.round((scanned / Math.max(1, total)) * 100),
        scanned,
        found: discoveredDevices.length,
        done: true,
        cancelled: true,
        result,
      });
      return;
    }

    // Bounded per-host enrichment pool respecting active ScanProfile
    await runWithConcurrency(
      liveIps,
      profileCfg.enrichmentConcurrency,
      async ip => {
        if (job.cancelled) return;
        const meta = targetMetaMap.get(ip);
        const nmapInfo = nmapMap.get(ip);
        const isDirectlyAttached = meta?.isDirectlyAttached ?? false;
        const isRouted = !isDirectlyAttached;
        const latencyMs = aliveHosts.get(ip);
        const isSelf = localIpSet.has(ip);
        const mac = isSelf
          ? netInfo.primaryInterface?.mac || '00:00:00:00:00:00'
          : isDirectlyAttached
          ? arpTable.get(ip) || nmapInfo?.mac || '—'
          : '—';
        const hasRealMac = !isRouted && mac !== '—' && mac !== '00:00:00:00:00:00';
        const vendor = hasRealMac
          ? lookupVendor(mac) !== 'Unknown Vendor'
            ? lookupVendor(mac)
            : nmapInfo?.vendor || 'Unknown Vendor'
          : isSelf
          ? 'This Device'
          : 'Unknown Vendor';
        const randomized = hasRealMac ? isRandomizedMac(mac) : false;

        // Only attribute mDNS/SSDP responses to hosts on directly attached subnets (never routed)
        const evidence: DiscoveryEvidence[] = isDirectlyAttached
          ? [...(mdnsMap.get(ip) || []), ...(ssdpMap.get(ip) || [])]
          : [];

        if (nmapInfo) {
          evidence.push({
            source: 'Nmap',
            ip,
            mac: nmapInfo.mac,
            key: 'host_probe',
            value: nmapInfo.osHint || `${nmapInfo.services.length} services`,
            observedAt: now,
          });
        }

        const [rdns, nbnsEv, rawServices] = await Promise.all([
          isSelf ? Promise.resolve(os.hostname()) : reverseDnsLookup(ip),
          job.snapshot.type === 'full' && !isSelf && isDirectlyAttached
            ? queryNbns(ip, mac !== '—' ? mac : undefined, 350)
            : Promise.resolve([]),
          nmapInfo && nmapInfo.services.length > 0
            ? Promise.resolve(nmapInfo.services)
            : job.snapshot.type === 'full'
            ? scanTcpPortsLive(ip, profileCfg.portScanConcurrency, job.abortController.signal, {
                portList: profileCfg.useSafePortsOnly ? SAFE_TCP_PORTS : undefined,
                delayMs: profileCfg.portScanDelayMs,
              })
            : Promise.resolve([]),
        ]);

        evidence.push(...nbnsEv);

        // Agentless multi-protocol hardware & banner enrichment (UPnP XML + SNMP MIB + HTTP/TLS/SSH banners)
        let openServices = rawServices;
        let osHint = nmapInfo?.osHint;
        let bannerMake: string | undefined;
        let bannerModel: string | undefined;
        let bannerModelNumber: string | undefined;
        let bannerFirmware: string | undefined;
        let bannerTypeHint: DeviceType | undefined;
        let snmpDetails: Awaited<ReturnType<typeof probeSnmpDeviceDetails>> = null;
        let cameraDetails: Awaited<ReturnType<typeof probeCameraDeviceDetails>> | null = null;
        let smbDetails: Awaited<ReturnType<typeof inspectSmbFingerprint>> | null = null;

        if (job.snapshot.type === 'full' && !job.cancelled) {
          const ssdpLoc = evidence.find(e => e.source === 'SSDP' && e.key === 'location')?.value;
          const vLower = vendor.toLowerCase();
          const isLikelyCamera =
            vLower.includes('hikvision') ||
            vLower.includes('dahua') ||
            vLower.includes('axis') ||
            vLower.includes('reolink') ||
            vLower.includes('amcrest') ||
            evidence.some(e => /hikvision|onvif|ipcamera|rtsp/i.test(e.value));
          const hasSmbOpen = rawServices.some(s => s.port === 445 && s.status === 'Open');

          const [bannerRes, ssdpXmlEv, snmpRes, cameraRes, smbRes] = await Promise.all([
            rawServices.length > 0
              ? grabServiceBanners(ip, rawServices, job.abortController.signal)
              : Promise.resolve(null),
            ssdpLoc && isDirectlyAttached
              ? fetchSsdpHardwareDetails(ip, ssdpLoc, 700, job.abortController.signal)
              : Promise.resolve([]),
            !isSelf ? probeSnmpDeviceDetails(ip, 'public', 400) : Promise.resolve(null),
            !isSelf
              ? probeCameraDeviceDetails(ip, rawServices, 650, job.abortController.signal, isLikelyCamera)
              : Promise.resolve(null),
            !isSelf && profileCfg.allowRawSmbProbe && hasSmbOpen
              ? inspectSmbFingerprint(ip, 445, 650, job.abortController.signal)
              : Promise.resolve(null),
          ]);

          if (bannerRes) {
            openServices = bannerRes.services;
            evidence.push(...bannerRes.evidence);
            if (!osHint && bannerRes.osHint) osHint = bannerRes.osHint;
            bannerMake = bannerRes.makeHint;
            bannerModel = bannerRes.modelHint;
            bannerModelNumber = bannerRes.modelNumberHint;
            bannerFirmware = bannerRes.firmwareHint;
            if (bannerRes.deviceTypeHint) bannerTypeHint = bannerRes.deviceTypeHint;
          }
          if (ssdpXmlEv.length > 0) {
            evidence.push(...ssdpXmlEv);
          }
          if (snmpRes) {
            snmpDetails = snmpRes;
            evidence.push(...snmpRes.evidence);
          }
          if (cameraRes) {
            cameraDetails = cameraRes;
            evidence.push(...cameraRes.evidence);
          }
          if (smbRes) {
            smbDetails = smbRes;
            evidence.push(...smbRes.evidence);
          }
        }

        const mdnsHost = evidence.find(e => e.source === 'mDNS' && e.key === 'hostname')?.value;
        const nbnsHost = evidence.find(e => e.source === 'NBNS' && e.key === 'hostname')?.value;
        const ssdpName = evidence.find(e => e.source === 'SSDP' && e.key === 'upnp_friendly_name')?.value;
        const hostname = mdnsHost || nbnsHost || nmapInfo?.hostname || snmpDetails?.sysName || rdns || '';

        const localHw = isSelf ? inspectLocalHardware() : undefined;
        const hwSynth = synthesizeHardwareDetails({
          ouiVendor: vendor,
          hostname: hostname || ssdpName,
          evidence,
          bannerMake,
          bannerModel,
          bannerModelNumber,
          bannerFirmware,
          bannerOs: osHint,
          nmapOs: nmapInfo?.osHint,
          snmpDetails: snmpDetails || undefined,
          cameraDetails: cameraDetails || undefined,
          localHardware: localHw,
        });

        const resolvedVendor = hwSynth.vendor;

        const displayName = isSelf
          ? `${os.hostname()} (This Device)`
          : hostname
          ? hostname.replace(/\.local$/i, '')
          : ssdpName
          ? ssdpName
          : isDirectlyAttached && netInfo.gateway && ip === netInfo.gateway
          ? `Gateway (${ip})`
          : resolvedVendor !== 'Unknown Vendor' && resolvedVendor !== 'Private / Randomized MAC'
          ? `${resolvedVendor.split(/[ ,]/)[0]} (${ip.split('.').pop()})`
          : ip;

        let inferredType = inferDeviceType(
          ip,
          isDirectlyAttached ? netInfo.gateway : '',
          netInfo.localIp,
          resolvedVendor,
          hostname || ssdpName || '',
          evidence,
          openServices
        );
        if (inferredType === 'Unknown' && (hwSynth.modelTypeHint || bannerTypeHint)) {
          inferredType = hwSynth.modelTypeHint || bannerTypeHint!;
        }

        const matchingSubnet =
          meta?.subnet ||
          allSubnets.find(s => ipMatchesCidr(ip, s.cidr)) ||
          resolvedSubnets.find(s => ipMatchesCidr(ip, s.cidr));

        const stableId = isRouted
          ? `dev-routed-${(matchingSubnet?.id || 'net').replace(/[^a-zA-Z0-9-]/g, '')}-${ip.replaceAll('.', '-')}`
          : hasRealMac
          ? `dev-${mac.replaceAll(':', '').toLowerCase()}`
          : `dev-${ip.replaceAll('.', '-')}`;

        const latencySuffix = isSelf
          ? latencyMs !== undefined
            ? `local, ${latencyMs}ms`
            : 'local'
          : latencyMs !== undefined
          ? `${latencyMs}ms`
          : 'ARP';

        const autoAsset =
          hwSynth.hardware?.model || hwSynth.hardware?.serialNumber
            ? {
                model: hwSynth.hardware.model,
                serialNumber: hwSynth.hardware.serialNumber,
              }
            : undefined;

        discoveredDevices.push({
          id: stableId,
          name: displayName,
          hostname: hostname || ip,
          ip,
          mac,
          vendor: resolvedVendor,
          type: inferredType,
          status: 'online',
          isRandomizedMac: randomized,
          isLocalHost: isSelf,
          isRouted,
          trustStatus: isSelf || (isDirectlyAttached && netInfo.gateway && ip === netInfo.gateway) ? 'known' : 'unknown',
          firstSeen: now,
          lastSeen: now,
          latencyMs,
          os: hwSynth.os,
          subnetId: matchingSubnet?.id,
          subnetCidr: matchingSubnet?.cidr || scopeCidrs[0] || netInfo.subnet,
          vlanId: matchingSubnet?.vlanId,
          hardware: hwSynth.hardware,
          asset: autoAsset,
          services: openServices,
          evidence,
          history: [
            {
              id: `h-disc-${Date.now()}-${ip}`,
              timestamp: now,
              type: 'discovered',
              description: `Discovered on ${matchingSubnet?.cidr || scopeCidrs[0] || netInfo.subnet} (${latencySuffix})`,
            },
          ],
        });
      },
      () => job.cancelled,
      profileCfg.enrichmentDelayMs
    );

    const { newCount } = this.store.upsertDiscoveredDevices(
      discoveredDevices,
      !job.cancelled,
      target === 'all' ? undefined : scopeCidrs,
      targetSet,
      scannedSubnetIds.size > 0 ? scannedSubnetIds : undefined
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
      const primarySub = allSubnets.find(s => s.cidr === netInfo.subnet || ipMatchesCidr(netInfo.localIp, s.cidr));
      if (primarySub) this.autoScanTimestamps.set(primarySub.id, finishedAt);
    }

    const targetLabel =
      target === 'all'
        ? `${resolvedSubnets.length} enabled subnets`
        : resolvedSubnets[0]?.cidr || scopeCidrs[0] || netInfo.subnet;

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
      cancelled: false,
    };

    if (this.activeScanId === job.snapshot.scanId) {
      this.activeScanId = null;
    }
    job.update({
      progress: 100,
      scanned: total,
      found: discoveredDevices.length,
      done: true,
      cancelled: false,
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
    const settings = this.store.getSettings();
    const activeProfile: ScanProfile = settings.scanProfile || 'edr-safe';
    const profileCfg = SCAN_PROFILES[activeProfile] || SCAN_PROFILES['edr-safe'];
    const ssdpLoc = (dev.evidence || []).find(e => e.source === 'SSDP' && e.key === 'location')?.value;
    const isLikelyCamera =
      dev.type === 'Camera' ||
      /hikvision|dahua|axis|reolink|amcrest/i.test(dev.vendor) ||
      (dev.evidence || []).some(e => /hikvision|onvif|ipcamera|rtsp/i.test(e.value));

    const [rawServices, ssdpXmlEv, snmpRes] = await Promise.all([
      scanTcpPortsLive(dev.ip, profileCfg.portScanConcurrency, undefined, {
        portList: profileCfg.useSafePortsOnly ? SAFE_TCP_PORTS : undefined,
        delayMs: profileCfg.portScanDelayMs,
      }),
      ssdpLoc && !dev.isRouted ? fetchSsdpHardwareDetails(dev.ip, ssdpLoc, 700) : Promise.resolve([]),
      !dev.isLocalHost ? probeSnmpDeviceDetails(dev.ip, 'public', 450) : Promise.resolve(null),
    ]);
    const [bannerRes, cameraRes] = await Promise.all([
      grabServiceBanners(dev.ip, rawServices),
      !dev.isLocalHost ? probeCameraDeviceDetails(dev.ip, rawServices, 650, undefined, isLikelyCamera) : Promise.resolve(null),
    ]);
    const extraEvidence: DiscoveryEvidence[] = [
      ...bannerRes.evidence,
      ...ssdpXmlEv,
      ...(snmpRes?.evidence || []),
      ...(cameraRes?.evidence || []),
    ];
    const combinedEvidence = [...extraEvidence, ...(dev.evidence || [])];
    const hwSynth = synthesizeHardwareDetails({
      ouiVendor: dev.vendor,
      hostname: dev.hostname,
      evidence: combinedEvidence,
      bannerMake: bannerRes.makeHint,
      bannerModel: bannerRes.modelHint,
      bannerModelNumber: bannerRes.modelNumberHint,
      bannerFirmware: bannerRes.firmwareHint,
      bannerOs: bannerRes.osHint,
      snmpDetails: snmpRes || undefined,
      cameraDetails: cameraRes || undefined,
      localHardware: dev.isLocalHost ? inspectLocalHardware() : undefined,
    });

    this.store.updateDeviceServices(
      id,
      bannerRes.services,
      extraEvidence,
      hwSynth.os || bannerRes.osHint,
      hwSynth.hardware?.model || bannerRes.modelHint,
      hwSynth.hardware,
      hwSynth.vendor
    );
    return bannerRes.services;
  }

  public async inspectDeviceAuthenticated(
    id: string,
    req: AuthInspectRequest
  ): Promise<AuthInspectResult> {
    const dev = this.store.getDevice(id);
    if (!dev) {
      throw new Error(`Device ${id} not found`);
    }
    if (dev.status === 'offline' && !dev.isLocalHost) {
      throw new Error(`Device ${dev.ip} is offline and cannot be reached for authenticated inspection.`);
    }

    const payload = await runAuthenticatedInspection(dev, req);
    const updated = this.store.applyAuthenticatedInspection(id, {
      protocolUsed: payload.protocolUsed,
      os: payload.os,
      vendor: payload.vendor,
      hardware: payload.hardware,
      installedSoftware: payload.installedSoftware,
      evidence: payload.evidence,
    });
    if (!updated) {
      throw new Error(`Device ${id} not found`);
    }

    this.store.addEvent({
      id: `evt-auth-${Date.now()}`,
      timestamp: new Date().toISOString(),
      type: 'service_change',
      title: 'Authenticated hardware & software inventory collected',
      deviceName: updated.customAlias || updated.name,
      deviceId: updated.id,
      ip: updated.ip,
      mac: updated.mac,
      details: `${payload.protocolUsed} · ${payload.installedSoftware.length} software/capability entries`,
    });

    return {
      success: true,
      protocolUsed: payload.protocolUsed,
      message: payload.message,
      device: updated,
      softwareCount: payload.installedSoftware.length,
    };
  }

  public getHistory(id: string): DeviceEvent[] {
    return this.store.getDevice(id)?.history || [];
  }
}

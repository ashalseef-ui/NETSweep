import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AssetSummary,
  DatabaseStats,
  DevicePatch,
  DeviceService,
  DiscoveryEvidence,
  HardwareDetails,
  MaintenanceResult,
  Settings,
  SnmpLinkNeighbor,
  SnmpPollSnapshot,
  SnmpPortMapping,
  SnmpTargetRecord,
  SubnetRecord,
  WireDevice,
  WireEvent,
} from './types.ts';
import { computeAssetSummary, sanitizeAssetPatch } from './assets.ts';
import { ipMatchesCidr, parseCidr } from './subnets.ts';
import { SqliteStorageBackend } from './sqliteStore.ts';

interface LedgerState {
  devices: WireDevice[];
  events: WireEvent[];
  subnets: SubnetRecord[];
  settings: Settings;
  scanCount: number;
  snmpTargets?: SnmpTargetRecord[];
  snmpTopology?: {
    portMappings: SnmpPortMapping[];
    linkNeighbors: SnmpLinkNeighbor[];
    lastPolledAt?: string;
  };
}

function resolveDataDir(): string {
  const homeDir = path.join(os.homedir(), '.seefscan');
  const legacyHomeDir = path.join(os.homedir(), '.netwatch');
  try {
    fs.mkdirSync(homeDir, { recursive: true });
    if (fs.existsSync(legacyHomeDir)) {
      for (const file of ['netwatch.db', 'ledger.json']) {
        const src = path.join(legacyHomeDir, file);
        const destName = file === 'netwatch.db' ? 'seefscan.db' : file;
        const dst = path.join(homeDir, destName);
        if (fs.existsSync(src) && !fs.existsSync(dst)) {
          try {
            fs.copyFileSync(src, dst);
          } catch {
            // ignore copy error
          }
        }
      }
    }
    return homeDir;
  } catch {
    const fallback = '/tmp/seefscan-data';
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

export const DATA_DIR = resolveDataDir();
export const DB_FILE = path.join(DATA_DIR, 'ledger.json');

export function defaultSettings(): Settings {
  return {
    autoDiscovery: true,
    scanInterval: '5m',
    scanProfile: 'edr-safe',
    notifyNewDevice: true,
    notifyDeviceOffline: false,
    notifyNetworkChange: true,
    launchAtStartup: false,
    startMinimized: false,
    useNmapWorker: false,
  };
}

function normalizeMac(mac: string | undefined): string {
  if (!mac) return '';
  return mac.trim().toLowerCase().replace(/-/g, ':');
}

export class LedgerStore {
  private sqlite: SqliteStorageBackend | null = null;
  private state: LedgerState;
  private snmpTargets: SnmpTargetRecord[] = [];
  private snmpTopology: {
    portMappings: SnmpPortMapping[];
    linkNeighbors: SnmpLinkNeighbor[];
    lastPolledAt?: string;
  } = { portMappings: [], linkNeighbors: [] };

  constructor() {
    this.sqlite = SqliteStorageBackend.tryCreate(DATA_DIR);
    this.state = this.load();
  }

  private readJsonFile(): Partial<LedgerState> | null {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<LedgerState>;
        if (parsed && Array.isArray(parsed.devices) && Array.isArray(parsed.events)) {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted JSON ledger
    }
    return null;
  }

  private load(): LedgerState {
    if (this.sqlite) {
      if (!this.sqlite.hasBeenInitialized()) {
        const legacy = this.readJsonFile();
        const initial: LedgerState = {
          devices: legacy?.devices || [],
          events: legacy?.events || [],
          subnets: Array.isArray(legacy?.subnets) ? legacy.subnets : [],
          settings: { ...defaultSettings(), ...(legacy?.settings || {}) },
          scanCount: typeof legacy?.scanCount === 'number' ? legacy.scanCount : 0,
        };
        this.sqlite.persistAll(initial);
        if (Array.isArray(legacy?.snmpTargets)) {
          for (const t of legacy.snmpTargets) {
            this.sqlite.upsertSnmpTarget(t);
          }
        }
        if (legacy?.snmpTopology) {
          this.sqlite.saveSnmpTopology(
            legacy.snmpTopology.portMappings || [],
            legacy.snmpTopology.linkNeighbors || [],
            legacy.snmpTopology.lastPolledAt || new Date().toISOString()
          );
        }
      }
      const loaded = this.sqlite.loadState(defaultSettings());
      this.snmpTargets = this.sqlite.getSnmpTargets();
      this.snmpTopology = this.sqlite.loadSnmpTopology();
      return {
        devices: loaded.devices,
        events: loaded.events,
        subnets: loaded.subnets,
        settings: { ...defaultSettings(), ...(loaded.settings || {}) },
        scanCount: loaded.scanCount,
      };
    }

    const legacy = this.readJsonFile();
    if (legacy) {
      this.snmpTargets = Array.isArray(legacy.snmpTargets) ? legacy.snmpTargets : [];
      this.snmpTopology = legacy.snmpTopology || { portMappings: [], linkNeighbors: [] };
      return {
        devices: legacy.devices || [],
        events: legacy.events || [],
        subnets: Array.isArray(legacy.subnets) ? legacy.subnets : [],
        settings: { ...defaultSettings(), ...(legacy.settings || {}) },
        scanCount: typeof legacy.scanCount === 'number' ? legacy.scanCount : 0,
      };
    }

    const empty: LedgerState = {
      devices: [],
      events: [],
      subnets: [],
      settings: defaultSettings(),
      scanCount: 0,
    };
    this.persist(empty);
    return empty;
  }

  public getStorageEngine(): 'sqlite' | 'json' {
    return this.sqlite ? 'sqlite' : 'json';
  }

  public persist(next: LedgerState = this.state): void {
    if (this.sqlite) {
      try {
        this.sqlite.persistAll(next);
        return;
      } catch {
        // fallback if SQLite write errors occur
      }
    }
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const payload: LedgerState = {
        ...next,
        snmpTargets: this.snmpTargets,
        snmpTopology: this.snmpTopology,
      };
      fs.writeFileSync(DB_FILE, JSON.stringify(payload, null, 2), 'utf-8');
    } catch {
      // ignore write failures in read-only environments
    }
  }

  public getDevices(): WireDevice[] {
    return this.state.devices.map(d => ({ ...d }));
  }

  public getDevice(id: string): WireDevice | undefined {
    const d = this.state.devices.find(dev => dev.id === id);
    return d ? { ...d } : undefined;
  }

  public upsertDiscoveredDevices(
    discovered: WireDevice[],
    markMissingOffline: boolean,
    scopeCidrs?: string[],
    scannedTargets?: Set<string>,
    scannedSubnetIds?: Set<string>
  ): { newCount: number; transitions: WireEvent[] } {
    const now = new Date().toISOString();
    const transitions: WireEvent[] = [];
    let newCount = 0;

    // Separate identity indexes:
    // - Directly attached L2 devices match by MAC (if real) or IP
    // - Routed devices match strictly by IP + subnetId (never by shared gateway MAC)
    const localByMac = new Map<string, number>();
    const localByIp = new Map<string, number>();
    const routedByIpSubnet = new Map<string, number>();
    const legacyRoutedCandidateByIp = new Map<string, number>();

    this.state.devices.forEach((d, idx) => {
      if (d.isRouted) {
        routedByIpSubnet.set(`${d.ip}::${d.subnetId || ''}`, idx);
      } else {
        if (d.mac && d.mac !== '00:00:00:00:00:00' && d.mac !== '—') {
          localByMac.set(`mac:${d.mac}`, idx);
        }
        localByIp.set(`ip:${d.ip}`, idx);
        if (d.mac === '—' || !d.mac) {
          legacyRoutedCandidateByIp.set(`${d.ip}::${d.subnetId || ''}`, idx);
        }
      }
    });

    const discoveredRecordIds = new Set<string>();

    for (const host of discovered) {
      let existingIdx: number | undefined;
      if (host.isRouted) {
        const key = `${host.ip}::${host.subnetId || ''}`;
        existingIdx = routedByIpSubnet.get(key) ?? legacyRoutedCandidateByIp.get(key);
      } else {
        const macKey =
          host.mac && host.mac !== '00:00:00:00:00:00' && host.mac !== '—'
            ? `mac:${host.mac}`
            : '';
        existingIdx = (macKey ? localByMac.get(macKey) : undefined) ?? localByIp.get(`ip:${host.ip}`);
      }

      if (existingIdx !== undefined) {
        const prev = this.state.devices[existingIdx];
        discoveredRecordIds.add(prev.id);
        const wasOffline = prev.status === 'offline';

        // Merge evidence without duplicates
        const mergedEvidence = [...(host.evidence || []), ...(prev.evidence || [])].filter(
          (ev, i, arr) => arr.findIndex(x => x.source === ev.source && x.key === ev.key && x.value === ev.value) === i
        );

        const nextHistory = [...(prev.history || [])];
        const latencyLabel = host.isLocalHost
          ? host.latencyMs !== undefined
            ? `local, ${host.latencyMs}ms`
            : 'local'
          : host.latencyMs !== undefined
          ? `${host.latencyMs}ms`
          : 'ok';

        if (wasOffline) {
          nextHistory.unshift({
            id: `h-on-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: now,
            type: 'online',
            description: `Came online (${latencyLabel})`,
          });
          transitions.push({
            id: `evt-on-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: now,
            type: 'online',
            title: 'Device came online',
            deviceName: prev.customAlias || host.name || prev.name,
            deviceId: prev.id,
            ip: host.ip,
            mac: host.isRouted ? '—' : host.mac !== '—' ? host.mac : prev.mac,
            details: `Responded on subnet (${latencyLabel})`,
          });
        }
        if (prev.ip !== host.ip) {
          nextHistory.unshift({
            id: `h-ip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: now,
            type: 'ip_changed',
            description: `IP changed from ${prev.ip} to ${host.ip}`,
          });
        }

        // Preserve user customAlias, type if user edited, trustStatus, notes, and manual asset fields
        const mergedAsset =
          prev.asset || host.asset
            ? {
                ...(host.asset || {}),
                ...(prev.asset || {}),
                model: prev.asset?.model || host.asset?.model,
                serialNumber: prev.asset?.serialNumber || host.asset?.serialNumber,
                switchPort: prev.asset?.switchPort || host.asset?.switchPort,
                vlanId: prev.asset?.vlanId || host.asset?.vlanId,
              }
            : undefined;

        const mergedHardware: HardwareDetails | undefined =
          prev.hardware || host.hardware
            ? {
                ...(prev.hardware || {}),
                ...(host.hardware || {}),
                make: host.hardware?.make || prev.hardware?.make,
                model: host.hardware?.model || prev.hardware?.model,
                modelNumber: host.hardware?.modelNumber || prev.hardware?.modelNumber,
                serialNumber: host.hardware?.serialNumber || prev.hardware?.serialNumber,
                firmware: host.hardware?.firmware || prev.hardware?.firmware,
                cpu: host.hardware?.cpu || prev.hardware?.cpu,
                memoryGb: host.hardware?.memoryGb ?? prev.hardware?.memoryGb,
                architecture: host.hardware?.architecture || prev.hardware?.architecture,
                board: host.hardware?.board || prev.hardware?.board,
                detectedVia: Array.from(
                  new Set([
                    ...(prev.hardware?.detectedVia || []),
                    ...(host.hardware?.detectedVia || []),
                  ])
                ),
              }
            : undefined;

        this.state.devices[existingIdx] = {
          ...prev,
          name: prev.name === prev.ip && host.name !== host.ip ? host.name : prev.name,
          hostname: host.hostname || prev.hostname,
          ip: host.ip,
          mac: host.isRouted ? '—' : host.mac && host.mac !== '—' ? host.mac : prev.mac,
          vendor:
            host.vendor && host.vendor !== 'Unknown Vendor' && host.vendor !== 'Private / Randomized MAC'
              ? host.vendor
              : prev.vendor !== 'Unknown Vendor'
              ? prev.vendor
              : host.vendor,
          type: prev.type === 'Unknown' ? host.type : prev.type,
          status: 'online',
          isLocalHost: host.isLocalHost ?? prev.isLocalHost,
          isRouted: host.isRouted ?? prev.isRouted,
          lastSeen: now,
          latencyMs: host.latencyMs,
          os: prev.hardware?.lastAuthenticatedScanAt && prev.os ? prev.os : host.os || prev.os,
          subnetId: host.subnetId ?? prev.subnetId,
          subnetCidr: host.subnetCidr ?? prev.subnetCidr,
          vlanId: prev.vlanId ?? host.vlanId,
          hardware: mergedHardware,
          asset: mergedAsset,
          services: host.services && host.services.length > 0 ? host.services : prev.services,
          installedSoftware: prev.installedSoftware,
          evidence: mergedEvidence,
          history: nextHistory.slice(0, 50),
        };
      } else {
        newCount++;
        const created: WireDevice = {
          ...host,
          isNew: true,
          firstSeen: now,
          lastSeen: now,
        };
        discoveredRecordIds.add(created.id);
        this.state.devices.unshift(created);
        transitions.push({
          id: `evt-new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: now,
          type: 'new_device',
          title: 'New device discovered',
          deviceName: created.name,
          deviceId: created.id,
          ip: created.ip,
          mac: created.mac,
          details: `Detected on subnet (${created.vendor})`,
        });
      }
    }

    if (markMissingOffline) {
      this.state.devices = this.state.devices.map(d => {
        if (discoveredRecordIds.has(d.id)) {
          return d;
        }
        // Only mark devices offline if their IP was actually in the scanned target set
        // (e.g. a /16 interface scoped to a local /24 slice never marks hosts outside that /24 offline)
        if (scannedTargets && scannedTargets.size > 0 && !scannedTargets.has(d.ip)) {
          return d;
        }
        // Also enforce CIDR & routed subnetId scoping when provided
        if (scopeCidrs && scopeCidrs.length > 0 && !scopeCidrs.some(cidr => ipMatchesCidr(d.ip, cidr))) {
          return d;
        }
        if (scannedSubnetIds && scannedSubnetIds.size > 0 && d.isRouted && d.subnetId && !scannedSubnetIds.has(d.subnetId)) {
          return d;
        }
        if (d.status === 'online') {
          transitions.push({
            id: `evt-off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: now,
            type: 'offline',
            title: 'Device went offline',
            deviceName: d.customAlias || d.name,
            deviceId: d.id,
            ip: d.ip,
            mac: d.mac,
            details: 'No response during live subnet sweep',
          });
          const offlineEvent = {
            id: `h-off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: now,
            type: 'offline' as const,
            description: 'Did not respond to subnet sweep',
          };
          const updated: WireDevice = {
            ...d,
            status: 'offline',
            latencyMs: undefined,
            history: [offlineEvent, ...(d.history || [])].slice(0, 50),
          };
          return updated;
        }
        return d;
      });
    }

    if (transitions.length > 0) {
      this.state.events = [...transitions, ...this.state.events].slice(0, 500);
    }

    this.persist();
    return { newCount, transitions };
  }

  public updateDevice(id: string, patch: DevicePatch): WireDevice | undefined {
    const idx = this.state.devices.findIndex(d => d.id === id);
    if (idx === -1) return undefined;

    const current = this.state.devices[idx];
    const updated: WireDevice = { ...current };

    if (patch.customAlias !== undefined) {
      updated.customAlias = patch.customAlias === '' ? undefined : patch.customAlias;
    }
    if (patch.notes !== undefined) {
      updated.notes = patch.notes === '' ? undefined : patch.notes;
    }
    if (patch.isNew !== undefined) {
      updated.isNew = patch.isNew;
    }
    if (patch.trustStatus !== undefined) {
      updated.trustStatus = patch.trustStatus;
    }
    if (patch.type !== undefined) {
      updated.type = patch.type;
    }
    if (patch.subnetId !== undefined) {
      updated.subnetId = patch.subnetId === '' ? undefined : patch.subnetId;
    }
    if (patch.subnetCidr !== undefined) {
      updated.subnetCidr = patch.subnetCidr === '' ? undefined : patch.subnetCidr;
    }
    if (patch.vlanId !== undefined) {
      updated.vlanId = patch.vlanId === '' ? undefined : patch.vlanId;
    }
    if (patch.asset !== undefined) {
      const cleaned = sanitizeAssetPatch({ ...(current.asset || {}), ...patch.asset });
      updated.asset = cleaned;
      if (cleaned?.vlanId) {
        updated.vlanId = cleaned.vlanId;
      }
    }

    this.state.devices[idx] = updated;
    this.persist();
    return { ...updated };
  }

  public updateDeviceServices(
    id: string,
    services: DeviceService[],
    extraEvidence: DiscoveryEvidence[] = [],
    osHint?: string,
    modelHint?: string,
    hardwarePatch?: HardwareDetails,
    vendorPatch?: string
  ): WireDevice | undefined {
    const idx = this.state.devices.findIndex(d => d.id === id);
    if (idx === -1) return undefined;
    const prev = this.state.devices[idx];
    const mergedEvidence = [...extraEvidence, ...(prev.evidence || [])].filter(
      (ev, i, arr) => arr.findIndex(x => x.source === ev.source && x.key === ev.key && x.value === ev.value) === i
    );
    const resolvedModel = modelHint || hardwarePatch?.model;
    const resolvedSerial = hardwarePatch?.serialNumber;
    const updatedAsset =
      resolvedModel || resolvedSerial
        ? {
            ...(prev.asset || {}),
            model: prev.asset?.model || resolvedModel,
            serialNumber: prev.asset?.serialNumber || resolvedSerial,
          }
        : prev.asset;

    const mergedHardware: HardwareDetails | undefined =
      prev.hardware || hardwarePatch
        ? {
            ...(prev.hardware || {}),
            ...(hardwarePatch || {}),
            detectedVia: Array.from(
              new Set([
                ...(prev.hardware?.detectedVia || []),
                ...(hardwarePatch?.detectedVia || []),
              ])
            ),
          }
        : undefined;

    this.state.devices[idx] = {
      ...prev,
      services,
      evidence: mergedEvidence,
      vendor:
        vendorPatch && (prev.vendor === 'Unknown Vendor' || prev.vendor === 'Private / Randomized MAC' || prev.vendor === 'This Device')
          ? vendorPatch
          : prev.vendor,
      os: osHint || prev.os,
      hardware: mergedHardware,
      asset: updatedAsset,
    };
    this.persist();
    return { ...this.state.devices[idx] };
  }

  public applyAuthenticatedInspection(
    id: string,
    payload: {
      protocolUsed: string;
      os?: string;
      vendor?: string;
      hardware: HardwareDetails;
      installedSoftware: WireDevice['installedSoftware'];
      evidence: DiscoveryEvidence[];
    }
  ): WireDevice | undefined {
    const idx = this.state.devices.findIndex(d => d.id === id);
    if (idx === -1) return undefined;
    const prev = this.state.devices[idx];
    const now = new Date().toISOString();

    const mergedEvidence = [...payload.evidence, ...(prev.evidence || [])].filter(
      (ev, i, arr) => arr.findIndex(x => x.source === ev.source && x.key === ev.key && x.value === ev.value) === i
    );

    const mergedHardware: HardwareDetails = {
      ...(prev.hardware || {}),
      ...payload.hardware,
      make: payload.hardware.make || prev.hardware?.make,
      model: payload.hardware.model || prev.hardware?.model,
      modelNumber: payload.hardware.modelNumber || prev.hardware?.modelNumber,
      serialNumber: payload.hardware.serialNumber || prev.hardware?.serialNumber,
      firmware: payload.hardware.firmware || prev.hardware?.firmware,
      cpu: payload.hardware.cpu || prev.hardware?.cpu,
      memoryGb: payload.hardware.memoryGb ?? prev.hardware?.memoryGb,
      architecture: payload.hardware.architecture || prev.hardware?.architecture,
      board: payload.hardware.board || prev.hardware?.board,
      detectedVia: Array.from(
        new Set([...(prev.hardware?.detectedVia || []), ...(payload.hardware.detectedVia || [])])
      ),
    };

    const updatedAsset =
      mergedHardware.model || mergedHardware.serialNumber
        ? {
            ...(prev.asset || {}),
            model: mergedHardware.model || prev.asset?.model,
            serialNumber: mergedHardware.serialNumber || prev.asset?.serialNumber,
          }
        : prev.asset;

    const histEntry = {
      id: `h-auth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      type: 'service_detected' as const,
      description: `Authenticated inspection (${payload.protocolUsed}): ${payload.installedSoftware?.length ?? 0} software/capability entries`,
    };

    this.state.devices[idx] = {
      ...prev,
      vendor:
        payload.vendor && (prev.vendor === 'Unknown Vendor' || prev.vendor === 'Private / Randomized MAC' || prev.vendor === 'This Device')
          ? payload.vendor
          : prev.vendor,
      os: payload.os || prev.os,
      hardware: mergedHardware,
      asset: updatedAsset,
      installedSoftware: payload.installedSoftware,
      evidence: mergedEvidence,
      history: [histEntry, ...(prev.history || [])].slice(0, 50),
    };
    this.persist();
    return { ...this.state.devices[idx] };
  }

  public mergeDevices(targetId: string, sourceId: string): boolean {
    if (targetId === sourceId) return false;
    const targetIdx = this.state.devices.findIndex(d => d.id === targetId);
    const sourceIdx = this.state.devices.findIndex(d => d.id === sourceId);
    if (targetIdx === -1 || sourceIdx === -1) return false;

    const target = this.state.devices[targetIdx];
    const source = this.state.devices[sourceIdx];
    const now = new Date().toISOString();

    const mergedHistory = [
      {
        id: `h-merge-${Date.now()}`,
        timestamp: now,
        type: 'device_merged' as const,
        description: `Merged identity from ${source.customAlias || source.name} (${source.mac} · ${source.ip})`,
      },
      ...(target.history || []),
      ...(source.history || []),
    ].slice(0, 50);

    const mergedEvidence = [...(target.evidence || []), ...(source.evidence || [])];
    const seenPortKeys = new Set<string>();
    const mergedServices = [...(target.services || []), ...(source.services || [])].filter(s => {
      const k = `${s.port}:${s.protocol}`;
      if (seenPortKeys.has(k)) return false;
      seenPortKeys.add(k);
      return true;
    });

    this.state.devices[targetIdx] = {
      ...target,
      hardware: target.hardware || source.hardware,
      installedSoftware: target.installedSoftware?.length ? target.installedSoftware : source.installedSoftware,
      history: mergedHistory,
      evidence: mergedEvidence,
      services: mergedServices,
    };
    this.state.devices.splice(sourceIdx, 1);

    this.state.events.unshift({
      id: `evt-merge-${Date.now()}`,
      timestamp: now,
      type: 'device_merged',
      title: 'Device identity merged',
      deviceName: target.customAlias || target.name,
      deviceId: target.id,
      ip: target.ip,
      mac: target.mac,
      details: `Consolidated ${source.name} (${source.mac}) into ${target.customAlias || target.name}`,
    });

    this.persist();
    return true;
  }

  public getEvents(): WireEvent[] {
    return [...this.state.events];
  }

  public addEvent(event: WireEvent): void {
    this.state.events.unshift(event);
    if (this.state.events.length > 500) {
      this.state.events = this.state.events.slice(0, 500);
    }
    this.persist();
  }

  public incrementScanCount(): void {
    this.state.scanCount += 1;
    this.persist();
  }

  public getSettings(): Settings {
    return { ...this.state.settings };
  }

  public updateSettings(next: Settings): Settings {
    this.state.settings = { ...next };
    this.persist();
    return { ...this.state.settings };
  }

  public getCustomSubnets(): SubnetRecord[] {
    return this.state.subnets.map(s => ({ ...s }));
  }

  public addCustomSubnet(input: {
    name: string;
    cidr: string;
    vlanId?: string;
    gateway?: string;
    description?: string;
    scanEnabled?: boolean;
  }): SubnetRecord {
    const parsed = parseCidr(input.cidr);
    if (this.state.subnets.some(s => s.cidr === parsed.cidr)) {
      throw new Error(`Subnet ${parsed.cidr} already exists in configured subnets.`);
    }
    const now = new Date().toISOString();
    const record: SubnetRecord = {
      id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim() || `Subnet ${parsed.cidr}`,
      cidr: parsed.cidr,
      vlanId: input.vlanId?.trim() || undefined,
      gateway: input.gateway?.trim() || undefined,
      description: input.description?.trim() || undefined,
      source: 'custom',
      scanEnabled: input.scanEnabled !== false,
      totalHosts: parsed.totalHosts,
    };
    this.state.subnets.push(record);
    this.addEvent({
      id: `evt-sub-${Date.now()}`,
      timestamp: now,
      type: 'subnet_added',
      title: 'Subnet configured',
      details: `${record.name} (${record.cidr}${record.vlanId ? ` · VLAN ${record.vlanId}` : ''})`,
    });
    this.persist();
    return { ...record };
  }

  public updateCustomSubnet(
    id: string,
    patch: Partial<Pick<SubnetRecord, 'name' | 'vlanId' | 'gateway' | 'description' | 'scanEnabled' | 'lastScannedAt'>>
  ): SubnetRecord | undefined {
    const idx = this.state.subnets.findIndex(s => s.id === id);
    if (idx === -1) return undefined;
    const prev = this.state.subnets[idx];
    const next: SubnetRecord = {
      ...prev,
      name: patch.name !== undefined ? patch.name.trim() || prev.name : prev.name,
      vlanId: patch.vlanId !== undefined ? patch.vlanId.trim() || undefined : prev.vlanId,
      gateway: patch.gateway !== undefined ? patch.gateway.trim() || undefined : prev.gateway,
      description: patch.description !== undefined ? patch.description.trim() || undefined : prev.description,
      scanEnabled: patch.scanEnabled !== undefined ? patch.scanEnabled : prev.scanEnabled,
      lastScannedAt: patch.lastScannedAt !== undefined ? patch.lastScannedAt : prev.lastScannedAt,
    };
    this.state.subnets[idx] = next;
    this.persist();
    return { ...next };
  }

  public removeCustomSubnet(id: string): boolean {
    const before = this.state.subnets.length;
    this.state.subnets = this.state.subnets.filter(s => s.id !== id);
    if (this.state.subnets.length === before) return false;
    this.persist();
    return true;
  }

  // --- SNMP Targets & Switch Topology ---

  public getSnmpTargets(): SnmpTargetRecord[] {
    return this.snmpTargets.map(t => ({ ...t }));
  }

  public getSnmpSnapshot(): SnmpPollSnapshot {
    return {
      targets: this.snmpTargets.map(({ community, ...rest }) => ({
        ...rest,
        hasCommunity: Boolean(community),
      })),
      portMappings: this.snmpTopology.portMappings.map(m => ({ ...m })),
      linkNeighbors: this.snmpTopology.linkNeighbors.map(l => ({ ...l })),
      lastPolledAt: this.snmpTopology.lastPolledAt,
    };
  }

  public addOrUpdateSnmpTarget(input: {
    id?: string;
    name: string;
    ip: string;
    community: string;
    port?: number;
    enabled?: boolean;
  }): SnmpTargetRecord {
    const ip = input.ip.trim();
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip) || ip.split('.').some(o => Number(o) > 255)) {
      throw new Error(`Invalid SNMP switch IPv4 address: ${input.ip}`);
    }
    const port = input.port && input.port >= 1 && input.port <= 65535 ? Math.floor(input.port) : 161;
    const community = input.community.trim() || 'public';
    const existing = this.snmpTargets.find(t => (input.id ? t.id === input.id : t.ip === ip));
    const record: SnmpTargetRecord = {
      id: existing?.id || `snmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim() || existing?.name || `Switch ${ip}`,
      ip,
      community: community || existing?.community || 'public',
      port,
      enabled: input.enabled !== undefined ? input.enabled : existing ? existing.enabled : true,
      lastPolledAt: existing?.lastPolledAt,
      sysName: existing?.sysName,
      sysDescr: existing?.sysDescr,
    };

    if (existing) {
      this.snmpTargets = this.snmpTargets.map(t => (t.id === existing.id ? record : t));
    } else {
      this.snmpTargets.push(record);
    }

    if (this.sqlite) {
      this.sqlite.upsertSnmpTarget(record);
    } else {
      this.persist();
    }
    return { ...record };
  }

  public removeSnmpTarget(id: string): boolean {
    const before = this.snmpTargets.length;
    this.snmpTargets = this.snmpTargets.filter(t => t.id !== id);
    if (this.snmpTargets.length === before) return false;
    if (this.sqlite) {
      this.sqlite.deleteSnmpTarget(id);
    } else {
      this.persist();
    }
    return true;
  }

  public saveSnmpPollResults(
    updatedTargets: SnmpTargetRecord[],
    portMappings: SnmpPortMapping[],
    linkNeighbors: SnmpLinkNeighbor[],
    polledAt: string
  ): number {
    for (const target of updatedTargets) {
      this.snmpTargets = this.snmpTargets.map(t => (t.id === target.id ? { ...target } : t));
      if (this.sqlite) {
        this.sqlite.upsertSnmpTarget(target);
      }
    }

    this.snmpTopology = { portMappings, linkNeighbors, lastPolledAt: polledAt };
    if (this.sqlite) {
      this.sqlite.saveSnmpTopology(portMappings, linkNeighbors, polledAt);
    }

    // Automatically enrich matching inventory devices with switch port, VLAN, and SNMP evidence
    const mappingByMac = new Map<string, SnmpPortMapping>();
    for (const m of portMappings) {
      mappingByMac.set(normalizeMac(m.mac), m);
    }

    let enrichedCount = 0;
    this.state.devices = this.state.devices.map(dev => {
      const m = mappingByMac.get(normalizeMac(dev.mac));
      if (!m) return dev;
      enrichedCount += 1;

      const switchPortLabel = `${m.switchName} · ${m.portName}`;
      const existingSwitchPort = dev.asset?.switchPort;
      const shouldUpdateSwitchPort =
        !existingSwitchPort || existingSwitchPort.startsWith(`${m.switchName} · `);

      const snmpEvidence: DiscoveryEvidence = {
        source: 'SNMP',
        ip: m.switchIp,
        mac: dev.mac,
        key: 'switch_port',
        value: m.vlanId ? `${switchPortLabel} (VLAN ${m.vlanId})` : switchPortLabel,
        observedAt: polledAt,
      };
      const mergedEvidence = [snmpEvidence, ...(dev.evidence || [])].filter(
        (ev, i, arr) => arr.findIndex(x => x.source === ev.source && x.key === ev.key && x.value === ev.value) === i
      );

      return {
        ...dev,
        vlanId: dev.vlanId || m.vlanId,
        asset: {
          ...(dev.asset || {}),
          switchPort: shouldUpdateSwitchPort ? switchPortLabel : existingSwitchPort,
          vlanId: dev.asset?.vlanId || m.vlanId,
        },
        evidence: mergedEvidence,
      };
    });

    this.persist();
    return enrichedCount;
  }

  public getAssetSummary(): AssetSummary {
    return computeAssetSummary(this.state.devices);
  }

  public getDatabaseStats(): DatabaseStats {
    let fileSizeBytes = 0;
    if (this.sqlite) {
      fileSizeBytes = this.sqlite.getFileSizeBytes();
    } else {
      try {
        if (fs.existsSync(DB_FILE)) {
          fileSizeBytes = fs.statSync(DB_FILE).size;
        }
      } catch {
        // ignore
      }
    }
    return {
      dbPath: this.sqlite ? this.sqlite.dbPath : DB_FILE,
      fileSizeBytes,
      deviceCount: this.state.devices.length,
      eventCount: this.state.events.length,
      scanCount: this.state.scanCount,
      subnetCount: this.state.subnets.length,
      walEnabled: true,
      storageEngine: this.getStorageEngine(),
    };
  }

  public vacuum(): MaintenanceResult {
    this.persist();
    if (this.sqlite) {
      this.sqlite.vacuum();
      return {
        success: true,
        message: 'SQLite WAL checkpointed and database vacuumed.',
      };
    }
    return {
      success: true,
      message: 'Local JSON ledger compacted and written to disk.',
    };
  }

  public integrityCheck(): MaintenanceResult {
    const ids = new Set<string>();
    for (const d of this.state.devices) {
      if (!d.id || !d.ip || ids.has(d.id)) {
        return { success: false, message: 'Integrity check detected duplicate or invalid device ID.' };
      }
      ids.add(d.id);
    }
    if (this.sqlite) {
      const check = this.sqlite.integrityCheck();
      return {
        success: check.ok,
        message: `SQLite PRAGMA integrity_check: ${check.detail}`,
      };
    }
    return { success: true, message: 'Integrity check result: ok' };
  }

  public pruneEvents(olderThanDays: number): number {
    const cutoff = Date.now() - olderThanDays * 86_400_000;
    const before = this.state.events.length;
    this.state.events = this.state.events.filter(evt => {
      const ts = new Date(evt.timestamp).getTime();
      return Number.isNaN(ts) || ts >= cutoff;
    });
    const deleted = before - this.state.events.length;
    this.persist();
    return deleted;
  }

  public clearHistory(): void {
    this.state.devices = [];
    this.state.events = [];
    this.state.scanCount = 0;
    this.persist();
  }
}

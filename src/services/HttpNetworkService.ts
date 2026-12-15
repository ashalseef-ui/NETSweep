import { Device, DeviceEvent, DeviceService, SoftwareAuditRequest, SoftwareInventoryReport } from '../types/device';
import { NetworkInfo, ScanResult } from '../types/network';
import { NetworkEvent } from '../types/events';
import { AppSettings, DatabaseStats, EngineCapabilities, MaintenanceResult, PruneResult } from '../types/settings';
import { CreateSubnetInput, SubnetRecord, UpdateSubnetInput } from '../types/subnet';
import { NeighborSnapshot } from '../types/neighbor';
import { AssetSummary } from '../types/asset';
import { CreateSnmpTargetInput, SnmpPollSnapshot, SnmpTargetView } from '../types/snmp';
import { ActiveScanSnapshot, NetworkService, ScanProgressCallback } from './NetworkService';

export interface EngineConnection {
  baseUrl: string;
  token: string;
}

/** Raw engine payloads: identical to the UI types except timestamps are RFC 3339. */
type WireDevice = Omit<Device, 'firstSeen' | 'lastSeen' | 'history'> & {
  firstSeen: string;
  lastSeen: string;
  history?: WireDeviceEvent[];
};
type WireDeviceEvent = DeviceEvent; // timestamp is an ISO string on the wire
type WireEvent = NetworkEvent;
type WireScanResult = ScanResult;

// ---- display formatting (the engine stays timezone-neutral) ----------------

const pad = (n: number) => String(n).padStart(2, '0');
const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** "23:14" today, "10-04 23:14" on earlier days. */
export function fmtClock(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return isSameDay(d, new Date()) ? hm : `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`;
}

/** "2026-10-04 23:14" in local time. */
export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtRelative(iso: string, now = Date.now()): string {
  const t = new Date(iso).getTime();
  if (isNaN(t)) return iso;
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 150) return 'Now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return fmtDateTime(iso);
}

function toDevice(w: WireDevice): Device {
  return {
    ...w,
    firstSeen: fmtDateTime(w.firstSeen),
    lastSeen: w.status === 'online' ? 'Now' : fmtRelative(w.lastSeen),
    lastSeenAt: w.lastSeen,
    history: w.history?.map(toDeviceEvent),
  };
}
const toDeviceEvent = (e: WireDeviceEvent): DeviceEvent => ({ ...e, timestamp: fmtDateTime(e.timestamp) });
const toEvent = (e: WireEvent): NetworkEvent => ({ ...e, timestamp: fmtClock(e.timestamp) });
const toScanResult = (r: WireScanResult): ScanResult => ({ ...r, timestamp: fmtClock(r.timestamp) });

export class EngineError extends Error {
  constructor(message: string, public code = 'internal', public status = 0) {
    super(message);
  }
}

/** NetworkService backed by the local SeefScan engine. */
export class HttpNetworkService implements NetworkService {
  constructor(private conn: EngineConnection) {}

  private async request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    let res: Response;
    const headers: Record<string, string> = {};
    if (this.conn.token) {
      headers.Authorization = `Bearer ${this.conn.token}`;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    try {
      res = await fetch(this.conn.baseUrl + path, {
        method,
        signal,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new EngineError('SeefScan engine is not reachable. Restart the application.', 'unreachable');
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    let data: unknown;
    try { data = text ? JSON.parse(text) : undefined; } catch { data = undefined; }
    if (!res.ok) {
      const err = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
      throw new EngineError(err?.message || `Engine returned HTTP ${res.status}`, err?.code, res.status);
    }
    return data as T;
  }

  async getNetworkInfo(): Promise<NetworkInfo> {
    return this.request<NetworkInfo>('GET', '/v1/network');
  }

  async getDevices(): Promise<Device[]> {
    return (await this.request<WireDevice[]>('GET', '/v1/devices')).map(toDevice);
  }

  async getDevice(id: string): Promise<Device | undefined> {
    try {
      return toDevice(await this.request<WireDevice>('GET', `/v1/devices/${encodeURIComponent(id)}`));
    } catch (e) {
      if (e instanceof EngineError && e.status === 404) return undefined;
      throw e;
    }
  }

  async getEvents(): Promise<NetworkEvent[]> {
    return (await this.request<WireEvent[]>('GET', '/v1/events')).map(toEvent);
  }

  async getDeviceHistory(id: string): Promise<DeviceEvent[]> {
    return (await this.request<WireDeviceEvent[]>('GET', `/v1/devices/${encodeURIComponent(id)}/history`)).map(toDeviceEvent);
  }

  async updateDevice(id: string, updates: Partial<Device>): Promise<Device> {
    const patch: Record<string, unknown> = {};
    // An absent value means "clear it", so send empty strings explicitly.
    if ('customAlias' in updates) patch.customAlias = updates.customAlias ?? '';
    if ('notes' in updates) patch.notes = updates.notes ?? '';
    if ('isNew' in updates) patch.isNew = !!updates.isNew;
    if ('trustStatus' in updates) patch.trustStatus = updates.trustStatus;
    if ('type' in updates && updates.type) patch.type = updates.type;
    if ('subnetId' in updates) patch.subnetId = updates.subnetId ?? '';
    if ('subnetCidr' in updates) patch.subnetCidr = updates.subnetCidr ?? '';
    if ('vlanId' in updates) patch.vlanId = updates.vlanId ?? '';
    if ('asset' in updates) patch.asset = updates.asset ?? {};
    return toDevice(await this.request<WireDevice>('PATCH', `/v1/devices/${encodeURIComponent(id)}`, patch));
  }

  async mergeDevices(targetId: string, sourceId: string): Promise<void> {
    await this.request('POST', `/v1/devices/${encodeURIComponent(targetId)}/merge`, { sourceId });
  }

  async pingDevice(ip: string): Promise<{ success: boolean; latencyMs: number }> {
    return this.request('POST', '/v1/ping', { ip });
  }

  async wakeOnLan(mac: string): Promise<{ success: boolean; message: string }> {
    return this.request('POST', '/v1/wol', { mac });
  }

  async scanDevicePorts(id: string): Promise<DeviceService[]> {
    return (await this.request<DeviceService[] | null>('POST', `/v1/devices/${encodeURIComponent(id)}/ports`)) ?? [];
  }

  async auditDeviceSoftware(
    id: string,
    request: SoftwareAuditRequest
  ): Promise<{ device: Device; report: SoftwareInventoryReport }> {
    const res = await this.request<{ device: WireDevice; report: SoftwareInventoryReport }>(
      'POST',
      `/v1/devices/${encodeURIComponent(id)}/software-audit`,
      request
    );
    return {
      device: toDevice(res.device),
      report: res.report,
    };
  }

  async scanNetwork(
    type: 'quick' | 'full' = 'quick',
    onProgress?: ScanProgressCallback,
    target = 'active',
    onScanStarted?: (scanId: string) => void
  ): Promise<ScanResult> {
    const { scanId } = await this.request<{ scanId: string }>('POST', '/v1/scans', { type, target });
    onScanStarted?.(scanId);
    return this.resumeScan(scanId, onProgress);
  }

  async getActiveScan(): Promise<ActiveScanSnapshot | null> {
    return this.request<ActiveScanSnapshot | null>('GET', '/v1/scans/active');
  }

  async cancelScan(scanId?: string): Promise<{ cancelled: boolean; scanId?: string }> {
    const path = scanId ? `/v1/scans/${encodeURIComponent(scanId)}/cancel` : '/v1/scans/cancel';
    return this.request<{ cancelled: boolean; scanId?: string }>('POST', path);
  }

  async resumeScan(scanId: string, onProgress?: ScanProgressCallback): Promise<ScanResult> {
    const streamHeaders: Record<string, string> = { Accept: 'text/event-stream' };
    if (this.conn.token) {
      streamHeaders.Authorization = `Bearer ${this.conn.token}`;
    }

    const maxAttempts = 12;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await fetch(`${this.conn.baseUrl}/v1/scans/${encodeURIComponent(scanId)}/stream`, {
          headers: streamHeaders,
        });
        if (!res.ok || !res.body) {
          throw new EngineError(`Scan stream failed (HTTP ${res.status})`, 'internal', res.status);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let sep: number;
          while ((sep = buf.indexOf('\n\n')) >= 0) {
            const frame = buf.slice(0, sep);
            buf = buf.slice(sep + 2);
            let event = 'message';
            let data = '';
            for (const line of frame.split('\n')) {
              if (line.startsWith('event:')) event = line.slice(6).trim();
              else if (line.startsWith('data:')) data += line.slice(5).trim();
            }
            if (!data) continue;
            const payload = JSON.parse(data);
            if (event === 'progress') {
              onProgress?.(payload.progress, payload.scanned, payload.total, payload.found);
            } else if (event === 'done') {
              reader.cancel().catch(() => {});
              return toScanResult(payload as WireScanResult);
            } else if (event === 'scan-error') {
              throw new EngineError(payload.message || 'Network scan failed', 'scan_failed');
            }
          }
        }
      } catch (err) {
        if (err instanceof EngineError && err.code === 'scan_failed') {
          throw err;
        }
      }

      // SSE dropped before completion — check snapshot & reconnect cleanly while server continues
      try {
        const snap = await this.request<ActiveScanSnapshot>('GET', `/v1/scans/${encodeURIComponent(scanId)}`);
        if (snap.done && snap.error) {
          throw new EngineError(snap.error, 'scan_failed');
        }
        if (snap.done && snap.result) {
          onProgress?.(snap.progress, snap.scanned, snap.total, snap.found);
          return toScanResult(snap.result as WireScanResult);
        }
        onProgress?.(snap.progress, snap.scanned, snap.total, snap.found);
      } catch (err) {
        if (err instanceof EngineError && (err.code === 'scan_failed' || err.status === 404)) {
          throw err;
        }
      }

      await new Promise(resolve => setTimeout(resolve, Math.min(2000, 400 + attempt * 250)));
    }

    throw new EngineError('Lost connection to scan stream after reconnect attempts.', 'unreachable');
  }

  async clearHistory(): Promise<void> {
    await this.request('DELETE', '/v1/data');
  }

  async openDataFolder(): Promise<void> {
    await this.request('POST', '/v1/data/open');
  }

  async getSettings(): Promise<AppSettings> {
    return this.request<AppSettings>('GET', '/v1/settings');
  }

  async updateSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
    return this.request<AppSettings>('PUT', '/v1/settings', settings);
  }

  async getDatabaseStats(): Promise<DatabaseStats> {
    return this.request<DatabaseStats>('GET', '/v1/data/stats');
  }

  async vacuumDatabase(): Promise<MaintenanceResult> {
    return this.request<MaintenanceResult>('POST', '/v1/data/vacuum');
  }

  async integrityCheck(): Promise<MaintenanceResult> {
    return this.request<MaintenanceResult>('POST', '/v1/data/integrity');
  }

  async getSubnets(): Promise<SubnetRecord[]> {
    return this.request<SubnetRecord[]>('GET', '/v1/subnets');
  }

  async createSubnet(input: CreateSubnetInput): Promise<SubnetRecord> {
    return this.request<SubnetRecord>('POST', '/v1/subnets', input);
  }

  async updateSubnet(id: string, updates: UpdateSubnetInput): Promise<SubnetRecord> {
    return this.request<SubnetRecord>('PATCH', `/v1/subnets/${encodeURIComponent(id)}`, updates);
  }

  async deleteSubnet(id: string): Promise<void> {
    await this.request('DELETE', `/v1/subnets/${encodeURIComponent(id)}`);
  }

  async getNeighbors(): Promise<NeighborSnapshot> {
    return this.request<NeighborSnapshot>('GET', '/v1/neighbors');
  }

  async getCapabilities(): Promise<EngineCapabilities> {
    return this.request<EngineCapabilities>('GET', '/v1/capabilities');
  }

  async getSnmpSnapshot(): Promise<SnmpPollSnapshot> {
    return this.request<SnmpPollSnapshot>('GET', '/v1/snmp');
  }

  async addSnmpTarget(input: CreateSnmpTargetInput): Promise<SnmpTargetView> {
    return this.request<SnmpTargetView>('POST', '/v1/snmp/targets', input);
  }

  async deleteSnmpTarget(id: string): Promise<void> {
    await this.request('DELETE', `/v1/snmp/targets/${encodeURIComponent(id)}`);
  }

  async pollSnmpTargets(): Promise<{ snapshot: SnmpPollSnapshot; reachableSwitches: number; enrichedDevices: number }> {
    return this.request('POST', '/v1/snmp/poll');
  }

  async getAssetSummary(): Promise<AssetSummary> {
    return this.request<AssetSummary>('GET', '/v1/assets/summary');
  }

  getAssetsExportUrl(format: 'csv' | 'json'): string {
    return `${this.conn.baseUrl}/v1/assets/export?format=${format}`;
  }

  async pruneEvents(olderThanDays = 30): Promise<PruneResult> {
    return this.request<PruneResult>('POST', '/v1/data/prune', { olderThanDays });
  }
}

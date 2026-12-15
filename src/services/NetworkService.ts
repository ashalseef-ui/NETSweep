import { Device, DeviceEvent, DeviceService, SoftwareAuditRequest, SoftwareInventoryReport } from '../types/device';
import { NetworkInfo, ScanResult } from '../types/network';
import { NetworkEvent } from '../types/events';
import { AppSettings, DatabaseStats, EngineCapabilities, MaintenanceResult, PruneResult } from '../types/settings';
import { CreateSubnetInput, SubnetRecord, UpdateSubnetInput } from '../types/subnet';
import { NeighborSnapshot } from '../types/neighbor';
import { AssetSummary } from '../types/asset';
import { CreateSnmpTargetInput, SnmpPollSnapshot, SnmpTargetView } from '../types/snmp';

export type ScanProgressCallback = (progress: number, scanned: number, total: number, found: number) => void;

export interface ActiveScanSnapshot {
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
  result?: ScanResult;
}

export interface NetworkService {
  getNetworkInfo(): Promise<NetworkInfo>;
  getDevices(): Promise<Device[]>;
  getDevice(id: string): Promise<Device | undefined>;
  scanNetwork(
    type?: 'quick' | 'full',
    onProgress?: ScanProgressCallback,
    target?: string,
    onScanStarted?: (scanId: string) => void
  ): Promise<ScanResult>;
  resumeScan?(scanId: string, onProgress?: ScanProgressCallback): Promise<ScanResult>;
  getActiveScan?(): Promise<ActiveScanSnapshot | null>;
  cancelScan?(scanId?: string): Promise<{ cancelled: boolean; scanId?: string }>;
  getEvents(): Promise<NetworkEvent[]>;
  getDeviceHistory(id: string): Promise<DeviceEvent[]>;
  updateDevice(id: string, updates: Partial<Device>): Promise<Device>;
  pingDevice(ip: string): Promise<{ success: boolean; latencyMs: number }>;
  wakeOnLan(mac: string): Promise<{ success: boolean; message: string }>;
  scanDevicePorts(id: string): Promise<DeviceService[]>;
  auditDeviceSoftware?(id: string, request: SoftwareAuditRequest): Promise<{ device: Device; report: SoftwareInventoryReport }>;
  mergeDevices?(targetId: string, sourceId: string): Promise<void>;

  // Multi-Subnet & IPAM
  getSubnets?(): Promise<SubnetRecord[]>;
  createSubnet?(input: CreateSubnetInput): Promise<SubnetRecord>;
  updateSubnet?(id: string, updates: UpdateSubnetInput): Promise<SubnetRecord>;
  deleteSubnet?(id: string): Promise<void>;

  // Live Neighbor Discovery & Switch SNMP / LLDP / CDP
  getNeighbors?(): Promise<NeighborSnapshot>;
  getSnmpSnapshot?(): Promise<SnmpPollSnapshot>;
  addSnmpTarget?(input: CreateSnmpTargetInput): Promise<SnmpTargetView>;
  deleteSnmpTarget?(id: string): Promise<void>;
  pollSnmpTargets?(): Promise<{ snapshot: SnmpPollSnapshot; reachableSwitches: number; enrichedDevices: number }>;

  // Asset Management
  getAssetSummary?(): Promise<AssetSummary>;
  getAssetsExportUrl?(format: 'csv' | 'json'): string;

  // Capabilities & Storage
  getCapabilities?(): Promise<EngineCapabilities>;
  getSettings?(): Promise<AppSettings>;
  updateSettings?(settings: Partial<AppSettings>): Promise<AppSettings>;
  getDatabaseStats?(): Promise<DatabaseStats>;
  vacuumDatabase?(): Promise<MaintenanceResult>;
  integrityCheck?(): Promise<MaintenanceResult>;
  pruneEvents?(olderThanDays?: number): Promise<PruneResult>;
  clearHistory?(): Promise<void>;
  openDataFolder?(): Promise<void>;
}

import { Device, DeviceEvent, DeviceService } from '../types/device';
import { NetworkInfo, ScanResult } from '../types/network';
import { NetworkEvent } from '../types/events';
import { AppSettings, DatabaseStats, MaintenanceResult, PruneResult } from '../types/settings';
import { CreateSubnetInput, SubnetRecord, UpdateSubnetInput } from '../types/subnet';
import { NeighborSnapshot } from '../types/neighbor';
import { AssetSummary } from '../types/asset';

export type ScanProgressCallback = (progress: number, scanned: number, total: number, found: number) => void;

export interface NetworkService {
  getNetworkInfo(): Promise<NetworkInfo>;
  getDevices(): Promise<Device[]>;
  getDevice(id: string): Promise<Device | undefined>;
  scanNetwork(type?: 'quick' | 'full', onProgress?: ScanProgressCallback, target?: string): Promise<ScanResult>;
  getEvents(): Promise<NetworkEvent[]>;
  getDeviceHistory(id: string): Promise<DeviceEvent[]>;
  updateDevice(id: string, updates: Partial<Device>): Promise<Device>;
  pingDevice(ip: string): Promise<{ success: boolean; latencyMs: number }>;
  wakeOnLan(mac: string): Promise<{ success: boolean; message: string }>;
  scanDevicePorts(id: string): Promise<DeviceService[]>;
  mergeDevices?(targetId: string, sourceId: string): Promise<void>;

  // Multi-Subnet & IPAM
  getSubnets?(): Promise<SubnetRecord[]>;
  createSubnet?(input: CreateSubnetInput): Promise<SubnetRecord>;
  updateSubnet?(id: string, updates: UpdateSubnetInput): Promise<SubnetRecord>;
  deleteSubnet?(id: string): Promise<void>;

  // Live Neighbor Discovery
  getNeighbors?(): Promise<NeighborSnapshot>;

  // Asset Management
  getAssetSummary?(): Promise<AssetSummary>;
  getAssetsExportUrl?(format: 'csv' | 'json'): string;

  getSettings?(): Promise<AppSettings>;
  updateSettings?(settings: Partial<AppSettings>): Promise<AppSettings>;
  getDatabaseStats?(): Promise<DatabaseStats>;
  vacuumDatabase?(): Promise<MaintenanceResult>;
  integrityCheck?(): Promise<MaintenanceResult>;
  pruneEvents?(olderThanDays?: number): Promise<PruneResult>;
  clearHistory?(): Promise<void>;
  openDataFolder?(): Promise<void>;
}

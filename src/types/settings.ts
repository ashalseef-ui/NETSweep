export type ScanProfile = 'edr-safe' | 'balanced' | 'fast';

export interface AppSettings {
  autoDiscovery: boolean;
  scanInterval: string; // '1m' | '5m' | '15m' | '1h' | 'manual'
  scanProfile?: ScanProfile;
  notifyNewDevice: boolean;
  notifyDeviceOffline: boolean;
  notifyNetworkChange: boolean;
  launchAtStartup: boolean;
  startMinimized: boolean;
  useNmapWorker?: boolean;
}

export interface EngineCapabilities {
  storageEngine: 'sqlite' | 'json';
  sqliteWal: boolean;
  bannerGrabbing: boolean;
  snmpLldpCdp: boolean;
  nmapAvailable: boolean;
  nmapVersion?: string;
}

export interface DatabaseStats {
  dbPath: string;
  fileSizeBytes: number;
  deviceCount: number;
  eventCount: number;
  scanCount: number;
  subnetCount?: number;
  walEnabled: boolean;
  storageEngine?: 'sqlite' | 'json';
}

export interface MaintenanceResult {
  success: boolean;
  message: string;
}

export interface PruneResult {
  deletedCount: number;
  olderThanDays: number;
}

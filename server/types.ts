export type DeviceType =
  | 'Router'
  | 'Computer'
  | 'Phone'
  | 'Tablet'
  | 'TV'
  | 'Printer'
  | 'Camera'
  | 'IoT'
  | 'Server'
  | 'Network Device'
  | 'Game Console'
  | 'Unknown';

export type DeviceStatus = 'online' | 'offline';
export type TrustStatus = 'known' | 'guest' | 'unknown';
export type DiscoverySource = 'ARP' | 'ICMP' | 'TCP' | 'NBNS' | 'mDNS' | 'SSDP' | 'rDNS';

export interface DeviceService {
  port: number;
  protocol: 'TCP' | 'UDP';
  service: string;
  status: 'Open' | 'Closed' | 'Filtered';
}

export interface DeviceEvent {
  id: string;
  timestamp: string;
  type: 'discovered' | 'online' | 'offline' | 'ip_changed' | 'service_detected' | 'device_merged';
  description: string;
}

export interface DiscoveryEvidence {
  id?: number;
  source: DiscoverySource;
  ip: string;
  mac?: string;
  key: string;
  value: string;
  observedAt: string;
  lastSeen?: string;
}

export interface WireDevice {
  id: string;
  name: string;
  customAlias?: string;
  hostname: string;
  ip: string;
  mac: string;
  vendor: string;
  type: DeviceType;
  status: DeviceStatus;
  isNew?: boolean;
  isRandomizedMac: boolean;
  trustStatus: TrustStatus;
  mergedInto?: string;
  firstSeen: string;
  lastSeen: string;
  latencyMs?: number;
  os?: string;
  notes?: string;
  services?: DeviceService[];
  history?: DeviceEvent[];
  evidence?: DiscoveryEvidence[];
}

export interface WireEvent {
  id: string;
  timestamp: string;
  type:
    | 'new_device'
    | 'online'
    | 'offline'
    | 'network_change'
    | 'scan'
    | 'service_change'
    | 'device_merged';
  title: string;
  deviceName?: string;
  deviceId?: string;
  ip?: string;
  mac?: string;
  details?: string;
}

export interface NetworkInterfaceItem {
  id: string;
  name: string;
  type: 'Wi-Fi' | 'Ethernet' | 'VPN';
  adapterName: string;
  ip: string;
  subnet: string;
  gateway: string;
  mac: string;
  status: 'Connected' | 'Disconnected';
  speedMbps?: number;
  isDefault: boolean;
}

export interface NetworkPingStats {
  currentMs: number;
  avgMs: number;
  peakMs: number;
  packetLossPercent: number;
  history: number[];
}

export interface NetworkInfo {
  networkName: string;
  ssid: string;
  interfaceName: string;
  interfaceType: 'Wi-Fi' | 'Ethernet' | 'VPN';
  gateway: string;
  subnet: string;
  dns: string[];
  localIp: string;
  publicIp?: string;
  broadcast: string;
  netmask: string;
  totalAddresses: number;
  activeAddresses: number;
  status: 'Connected' | 'Disconnected' | 'Error';
  pingStats: NetworkPingStats;
  interfaces: NetworkInterfaceItem[];
}

export interface WireScanResult {
  scanId: string;
  type: 'quick' | 'full';
  scannedAddresses: number;
  totalAddresses: number;
  devicesFound: number;
  newDevices: number;
  errors: number;
  durationMs: number;
  timestamp: string;
}

export interface DevicePatch {
  customAlias?: string;
  notes?: string;
  isNew?: boolean;
  trustStatus?: TrustStatus;
  type?: DeviceType;
}

export interface Settings {
  autoDiscovery: boolean;
  scanInterval: '1m' | '5m' | '15m' | '1h' | 'manual';
  notifyNewDevice: boolean;
  notifyDeviceOffline: boolean;
  notifyNetworkChange: boolean;
  launchAtStartup: boolean;
  startMinimized: boolean;
}

export interface DatabaseStats {
  dbPath: string;
  fileSizeBytes: number;
  deviceCount: number;
  eventCount: number;
  scanCount: number;
  walEnabled: boolean;
}

export interface MaintenanceResult {
  success: boolean;
  message: string;
}

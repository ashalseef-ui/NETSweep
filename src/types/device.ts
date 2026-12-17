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

export interface DeviceService {
  port: number;
  protocol: 'TCP' | 'UDP';
  service: string;
  status: 'Open' | 'Closed' | 'Filtered';
  banner?: string;
}

export interface DeviceEvent {
  id: string;
  timestamp: string;
  type: 'discovered' | 'online' | 'offline' | 'ip_changed' | 'service_detected' | 'device_merged';
  description: string;
}

export type DiscoverySource =
  | 'ARP'
  | 'ICMP'
  | 'TCP'
  | 'NBNS'
  | 'mDNS'
  | 'SSDP'
  | 'rDNS'
  | 'TLS'
  | 'HTTP'
  | 'SSH'
  | 'Banner'
  | 'SNMP'
  | 'LLDP'
  | 'CDP'
  | 'Nmap'
  | 'SMB'
  | 'WinRM'
  | 'ISAPI'
  | 'ONVIF';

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

export interface DeviceAssetInfo {
  assetTag?: string;
  owner?: string;
  department?: string;
  location?: string;
  rack?: string;
  switchPort?: string;
  serialNumber?: string;
  model?: string;
  criticality?: 'critical' | 'high' | 'standard' | 'low';
  ipAssignment?: 'dhcp' | 'static' | 'reserved';
  purchaseDate?: string;
  warrantyExpiry?: string;
  auditStatus?: 'verified' | 'pending' | 'flagged';
  vlanId?: string;
}

export interface InstalledSoftwareItem {
  name: string;
  version?: string;
  publisher?: string;
  installDate?: string;
}

export interface StorageVolumeInfo {
  name: string;
  totalGb?: number;
  freeGb?: number;
  status?: string;
}

export interface HardwareDetails {
  make?: string;
  model?: string;
  modelNumber?: string;
  serialNumber?: string;
  firmware?: string;
  biosVersion?: string;
  cpu?: string;
  memoryGb?: number;
  architecture?: string;
  board?: string;
  uptime?: string;
  osBuild?: string;
  domainOrWorkgroup?: string;
  storageTotalGb?: number;
  storageVolumes?: StorageVolumeInfo[];
  authMethod?: string;
  lastAuthenticatedScanAt?: string;
  detectedVia?: string[];
}

export interface Device {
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
  isRandomizedMac?: boolean;
  isLocalHost?: boolean;
  isRouted?: boolean;
  trustStatus?: TrustStatus;
  mergedInto?: string;
  firstSeen: string;
  lastSeen: string;
  /** RFC 3339 instant behind `lastSeen` (real engine only), used for sorting. */
  lastSeenAt?: string;
  latencyMs?: number;
  os?: string;
  notes?: string;
  subnetId?: string;
  subnetCidr?: string;
  vlanId?: string;
  hardware?: HardwareDetails;
  asset?: DeviceAssetInfo;
  services?: DeviceService[];
  installedSoftware?: InstalledSoftwareItem[];
  history?: DeviceEvent[];
  evidence?: DiscoveryEvidence[];
}

export type AuthInspectProtocol = 'auto' | 'winrm' | 'ssh' | 'hikvision-isapi' | 'onvif';

export interface AuthInspectRequest {
  protocol: AuthInspectProtocol;
  username?: string;
  password?: string;
  domain?: string;
  port?: number;
  useTls?: boolean;
  privateKeyPath?: string;
}

export interface AuthInspectResult {
  success: boolean;
  protocolUsed: string;
  message: string;
  device: Device;
  softwareCount: number;
}

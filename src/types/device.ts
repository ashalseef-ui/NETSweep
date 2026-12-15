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
  | 'Nmap';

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

export interface HardwareDetails {
  make?: string;
  model?: string;
  modelNumber?: string;
  serialNumber?: string;
  firmware?: string;
  cpu?: string;
  memoryGb?: number;
  architecture?: string;
  board?: string;
  detectedVia?: string[];
}

export type SoftwareAuditProtocol = 'ssh' | 'winrm' | 'wmi' | 'local';

export interface SoftwarePackage {
  name: string;
  version: string;
  publisher?: string;
  architecture?: string;
  installDate?: string;
  source?: string;
  licenseStatus?: 'licensed' | 'open-source' | 'unknown' | 'flagged';
}

export interface SoftwarePatch {
  id: string;
  title?: string;
  description?: string;
  installedOn?: string;
  status: 'installed' | 'pending';
}

export interface SoftwareInventoryReport {
  auditedAt: string;
  protocol: SoftwareAuditProtocol;
  osName?: string;
  osVersion?: string;
  kernelOrBuild?: string;
  packageManager?: string;
  totalPackages: number;
  installedPatchesCount: number;
  pendingUpdatesCount: number;
  complianceStatus: 'compliant' | 'updates-pending' | 'review-needed';
  packages: SoftwarePackage[];
  patches: SoftwarePatch[];
  notes?: string;
}

export interface SoftwareAuditRequest {
  protocol: SoftwareAuditProtocol;
  port?: number;
  username?: string;
  password?: string;
  privateKey?: string;
  useTls?: boolean;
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
  history?: DeviceEvent[];
  evidence?: DiscoveryEvidence[];
  softwareInventory?: SoftwareInventoryReport;
}

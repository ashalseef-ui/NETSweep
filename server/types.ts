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
  | 'SMB';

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
  isLocalHost?: boolean;
  isRouted?: boolean;
  trustStatus: TrustStatus;
  mergedInto?: string;
  firstSeen: string;
  lastSeen: string;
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
    | 'device_merged'
    | 'subnet_added'
    | 'neighbor_conflict'
    | 'asset_updated'
    | 'snmp_poll';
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
  target?: string;
  scannedAddresses: number;
  totalAddresses: number;
  devicesFound: number;
  newDevices: number;
  errors: number;
  durationMs: number;
  timestamp: string;
  cancelled?: boolean;
}

export interface DevicePatch {
  customAlias?: string;
  notes?: string;
  isNew?: boolean;
  trustStatus?: TrustStatus;
  type?: DeviceType;
  subnetId?: string;
  subnetCidr?: string;
  vlanId?: string;
  asset?: DeviceAssetInfo;
}

export interface SubnetRecord {
  id: string;
  name: string;
  cidr: string;
  vlanId?: string;
  gateway?: string;
  description?: string;
  interfaceName?: string;
  source: 'auto' | 'custom';
  scanEnabled: boolean;
  lastScannedAt?: string;
  totalHosts: number;
  deviceCount?: number;
  onlineCount?: number;
  utilizationPercent?: number;
}

export interface NeighborEntry {
  id: string;
  ip: string;
  mac: string;
  family: 'IPv4' | 'IPv6';
  interfaceName: string;
  state: 'REACHABLE' | 'STALE' | 'DELAY' | 'PROBE' | 'PERMANENT' | 'DYNAMIC' | 'STATIC' | 'INCOMPLETE' | 'UNKNOWN';
  vendor: string;
  isRandomizedMac: boolean;
  isGateway: boolean;
  hopType: 'direct-l2' | 'gateway' | 'route-hop';
  discoverySource: 'ARP' | 'NDP' | 'Route' | 'mDNS' | 'SSDP';
  hostname?: string;
  deviceId?: string;
  deviceName?: string;
  observedAt: string;
}

export interface NeighborConflict {
  ip: string;
  macs: string[];
  reason: string;
}

export interface NeighborSnapshot {
  neighbors: NeighborEntry[];
  conflicts: NeighborConflict[];
  observedAt: string;
}

export interface AssetSummary {
  totalDevices: number;
  taggedAssets: number;
  verifiedAssets: number;
  pendingAssets: number;
  flaggedAssets: number;
  criticalAssets: number;
  staticIpAssets: number;
  expiringWarranties: number;
  expiredWarranties: number;
}

export interface SnmpTargetRecord {
  id: string;
  name: string;
  ip: string;
  community: string;
  port: number;
  enabled: boolean;
  lastPolledAt?: string;
  sysName?: string;
  sysDescr?: string;
}

export interface SnmpPortMapping {
  switchIp: string;
  switchName: string;
  mac: string;
  ifIndex: number;
  portName: string;
  vlanId?: string;
  deviceId?: string;
  deviceIp?: string;
  deviceName?: string;
}

export interface SnmpLinkNeighbor {
  switchIp: string;
  switchName: string;
  localPort: string;
  remoteDevice: string;
  remotePort: string;
  remotePlatform?: string;
  protocol: 'LLDP' | 'CDP';
}

export interface SnmpPollSnapshot {
  targets: Array<Omit<SnmpTargetRecord, 'community'> & { hasCommunity: boolean }>;
  portMappings: SnmpPortMapping[];
  linkNeighbors: SnmpLinkNeighbor[];
  lastPolledAt?: string;
}

export interface EngineCapabilities {
  storageEngine: 'sqlite' | 'json';
  sqliteWal: boolean;
  bannerGrabbing: boolean;
  snmpLldpCdp: boolean;
  nmapAvailable: boolean;
  nmapVersion?: string;
}

export interface Settings {
  autoDiscovery: boolean;
  scanInterval: '1m' | '5m' | '15m' | '1h' | 'manual';
  notifyNewDevice: boolean;
  notifyDeviceOffline: boolean;
  notifyNetworkChange: boolean;
  launchAtStartup: boolean;
  startMinimized: boolean;
  useNmapWorker?: boolean;
}

export interface DatabaseStats {
  dbPath: string;
  fileSizeBytes: number;
  deviceCount: number;
  eventCount: number;
  scanCount: number;
  subnetCount: number;
  walEnabled: boolean;
  storageEngine?: 'sqlite' | 'json';
}

export interface MaintenanceResult {
  success: boolean;
  message: string;
}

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

export interface CreateSubnetInput {
  name: string;
  cidr: string;
  vlanId?: string;
  gateway?: string;
  description?: string;
  scanEnabled?: boolean;
}

export interface UpdateSubnetInput {
  name?: string;
  vlanId?: string;
  gateway?: string;
  description?: string;
  scanEnabled?: boolean;
}

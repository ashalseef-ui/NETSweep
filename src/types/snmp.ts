export interface SnmpTargetView {
  id: string;
  name: string;
  ip: string;
  port: number;
  enabled: boolean;
  hasCommunity: boolean;
  lastPolledAt?: string;
  sysName?: string;
  sysDescr?: string;
}

export interface CreateSnmpTargetInput {
  name?: string;
  ip: string;
  community: string;
  port?: number;
  enabled?: boolean;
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
  targets: SnmpTargetView[];
  portMappings: SnmpPortMapping[];
  linkNeighbors: SnmpLinkNeighbor[];
  lastPolledAt?: string;
}

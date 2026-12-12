export type NeighborState =
  | 'REACHABLE'
  | 'STALE'
  | 'DELAY'
  | 'PROBE'
  | 'PERMANENT'
  | 'DYNAMIC'
  | 'STATIC'
  | 'INCOMPLETE'
  | 'UNKNOWN';

export interface NeighborEntry {
  id: string;
  ip: string;
  mac: string;
  family: 'IPv4' | 'IPv6';
  interfaceName: string;
  state: NeighborState;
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

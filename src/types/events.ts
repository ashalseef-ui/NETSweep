export type EventType =
  | 'new_device'
  | 'online'
  | 'offline'
  | 'network_change'
  | 'scan'
  | 'service_change'
  | 'device_merged'
  | 'subnet_added'
  | 'neighbor_conflict'
  | 'asset_updated';

export interface NetworkEvent {
  id: string;
  timestamp: string;
  type: EventType;
  title: string;
  deviceName?: string;
  deviceId?: string;
  ip?: string;
  mac?: string;
  details?: string;
}

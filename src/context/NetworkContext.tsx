import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Device, DeviceService } from '../types/device';
import { NetworkInfo, ScanResult } from '../types/network';
import { NetworkEvent } from '../types/events';
import { NetworkService } from '../services/NetworkService';
import { HttpNetworkService } from '../services/HttpNetworkService';

export type AppPage =
  | 'dashboard'
  | 'devices'
  | 'device-details'
  | 'network'
  | 'scanner'
  | 'events'
  | 'settings';

interface ScanProgressInfo {
  progress: number;
  scanned: number;
  total: number;
  found: number;
}

interface NetworkContextType {
  service: NetworkService;
  devices: Device[];
  networkInfo: NetworkInfo | null;
  events: NetworkEvent[];
  selectedDevice: Device | null;
  selectedDeviceId: string | null;
  activePage: AppPage;
  isScanning: boolean;
  scanProgress: ScanProgressInfo;
  lastScanResult: ScanResult | null;
  isLoading: boolean;
  error: string | null;

  navigateTo: (page: AppPage, deviceId?: string) => void;
  selectDevice: (id: string | null) => void;
  startScan: (type?: 'quick' | 'full') => Promise<ScanResult | null>;
  refresh: () => Promise<void>;
  updateDevice: (id: string, updates: Partial<Device>) => Promise<void>;
  mergeDevices: (targetId: string, sourceId: string) => Promise<void>;
  pingDevice: (ip: string) => Promise<{ success: boolean; latencyMs: number }>;
  wakeOnLan: (mac: string) => Promise<{ success: boolean; message: string }>;
  scanDevicePorts: (id: string) => Promise<DeviceService[]>;
  clearError: () => void;
}

const NetworkContext = createContext<NetworkContextType | undefined>(undefined);
const fallbackHttpService = new HttpNetworkService({ baseUrl: '', token: '' });

export const NetworkProvider: React.FC<{
  children: React.ReactNode;
  service?: NetworkService;
  startupError?: string;
}> = ({ children, service = fallbackHttpService, startupError }) => {
  const [devices, setDevices] = useState<Device[]>([]);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [events, setEvents] = useState<NetworkEvent[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<AppPage>('dashboard');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState<ScanProgressInfo>({
    progress: 0,
    scanned: 0,
    total: 0,
    found: 0
  });
  const [lastScanResult, setLastScanResult] = useState<ScanResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(startupError ?? null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [devs, net, evts] = await Promise.all([
        service.getDevices(),
        service.getNetworkInfo(),
        service.getEvents()
      ]);
      setDevices(devs);
      setNetworkInfo(net);
      setEvents(evts);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to query local network state';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [service]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectDevice = useCallback((id: string | null) => {
    setSelectedDeviceId(id);
    if (id) {
      setActivePage('device-details');
    }
  }, []);

  const navigateTo = useCallback((page: AppPage, deviceId?: string) => {
    setActivePage(page);
    if (deviceId !== undefined) {
      setSelectedDeviceId(deviceId);
    } else if (page !== 'device-details') {
      setSelectedDeviceId(null);
    }
  }, []);

  const startScan = useCallback(
    async (type: 'quick' | 'full' = 'quick'): Promise<ScanResult | null> => {
      if (isScanning) return null;
      setIsScanning(true);
      setError(null);
      setScanProgress({ progress: 0, scanned: 0, total: networkInfo?.totalAddresses || 254, found: 0 });

      try {
        const result = await service.scanNetwork(type, (progress, scanned, total, found) => {
          setScanProgress({ progress, scanned, total, found });
        });
        setLastScanResult(result);
        const [devs, net, evts] = await Promise.all([
          service.getDevices(),
          service.getNetworkInfo(),
          service.getEvents()
        ]);
        setDevices(devs);
        setNetworkInfo(net);
        setEvents(evts);
        return result;
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Network scan encountered an error';
        setError(message);
        return null;
      } finally {
        setIsScanning(false);
      }
    },
    [isScanning, service, networkInfo?.totalAddresses]
  );

  const refresh = useCallback(async () => {
    setIsLoading(true);
    await loadData();
  }, [loadData]);

  const updateDevice = useCallback(
    async (id: string, updates: Partial<Device>) => {
      try {
        const updated = await service.updateDevice(id, updates);
        setDevices(prev => prev.map(d => (d.id === id ? updated : d)));
      } catch (err: unknown) {
        console.error('Failed to update device', err);
      }
    },
    [service]
  );

  const mergeDevices = useCallback(
    async (targetId: string, sourceId: string) => {
      try {
        if (service.mergeDevices) {
          await service.mergeDevices(targetId, sourceId);
          await loadData();
          setSelectedDeviceId(targetId);
        }
      } catch (err: unknown) {
        console.error('Failed to merge devices', err);
        const message = err instanceof Error ? err.message : 'Failed to merge devices';
        setError(message);
      }
    },
    [service, loadData]
  );

  const pingDevice = useCallback(
    async (ip: string) => {
      return service.pingDevice(ip);
    },
    [service]
  );

  const wakeOnLan = useCallback(
    async (mac: string) => {
      return service.wakeOnLan(mac);
    },
    [service]
  );

  const scanDevicePorts = useCallback(
    async (id: string) => {
      const openPorts = await service.scanDevicePorts(id);
      setDevices(prev =>
        prev.map(d => (d.id === id ? { ...d, services: openPorts } : d))
      );
      return openPorts;
    },
    [service]
  );

  const clearError = useCallback(() => {
    setError(null);
    loadData();
  }, [loadData]);

  const selectedDevice = devices.find(d => d.id === selectedDeviceId) || null;

  return (
    <NetworkContext.Provider
      value={{
        service,
        devices,
        networkInfo,
        events,
        selectedDevice,
        selectedDeviceId,
        activePage,
        isScanning,
        scanProgress,
        lastScanResult,
        isLoading,
        error,
        navigateTo,
        selectDevice,
        startScan,
        refresh,
        updateDevice,
        mergeDevices,
        pingDevice,
        wakeOnLan,
        scanDevicePorts,
        clearError
      }}
    >
      {children}
    </NetworkContext.Provider>
  );
};

export const useNetwork = (): NetworkContextType => {
  const context = useContext(NetworkContext);
  if (!context) {
    throw new Error('useNetwork must be used within a NetworkProvider');
  }
  return context;
};

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { Device, DeviceService, SoftwareAuditRequest, SoftwareInventoryReport } from '../types/device';
import { NetworkInfo, ScanResult } from '../types/network';
import { NetworkEvent } from '../types/events';
import { CreateSubnetInput, SubnetRecord, UpdateSubnetInput } from '../types/subnet';
import { NeighborSnapshot } from '../types/neighbor';
import { AssetSummary } from '../types/asset';
import { EngineCapabilities } from '../types/settings';
import { CreateSnmpTargetInput, SnmpPollSnapshot } from '../types/snmp';
import { NetworkService } from '../services/NetworkService';
import { HttpNetworkService } from '../services/HttpNetworkService';

export type AppPage =
  | 'dashboard'
  | 'devices'
  | 'device-details'
  | 'network'
  | 'subnets'
  | 'neighbors'
  | 'assets'
  | 'scanner'
  | 'events'
  | 'themes'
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
  subnets: SubnetRecord[];
  neighbors: NeighborSnapshot | null;
  snmpSnapshot: SnmpPollSnapshot | null;
  capabilities: EngineCapabilities | null;
  assetSummary: AssetSummary | null;
  selectedDevice: Device | null;
  selectedDeviceId: string | null;
  activePage: AppPage;
  isScanning: boolean;
  activeScanId: string | null;
  scanProgress: ScanProgressInfo;
  lastScanResult: ScanResult | null;
  isLoading: boolean;
  error: string | null;

  navigateTo: (page: AppPage, deviceId?: string) => void;
  selectDevice: (id: string | null) => void;
  startScan: (type?: 'quick' | 'full', target?: string) => Promise<ScanResult | null>;
  cancelScan: () => Promise<void>;
  refresh: () => Promise<void>;
  refreshSubnets: () => Promise<void>;
  createSubnet: (input: CreateSubnetInput) => Promise<SubnetRecord>;
  updateSubnet: (id: string, updates: UpdateSubnetInput) => Promise<void>;
  deleteSubnet: (id: string) => Promise<void>;
  refreshNeighbors: () => Promise<void>;
  addSnmpTarget: (input: CreateSnmpTargetInput) => Promise<void>;
  deleteSnmpTarget: (id: string) => Promise<void>;
  pollSnmpTargets: () => Promise<{ reachableSwitches: number; enrichedDevices: number }>;
  updateDevice: (id: string, updates: Partial<Device>) => Promise<void>;
  mergeDevices: (targetId: string, sourceId: string) => Promise<void>;
  pingDevice: (ip: string) => Promise<{ success: boolean; latencyMs: number }>;
  wakeOnLan: (mac: string) => Promise<{ success: boolean; message: string }>;
  scanDevicePorts: (id: string) => Promise<DeviceService[]>;
  auditDeviceSoftware: (id: string, request: SoftwareAuditRequest) => Promise<SoftwareInventoryReport>;
  clearHistory: () => Promise<void>;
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
  const [subnets, setSubnets] = useState<SubnetRecord[]>([]);
  const [neighbors, setNeighbors] = useState<NeighborSnapshot | null>(null);
  const [snmpSnapshot, setSnmpSnapshot] = useState<SnmpPollSnapshot | null>(null);
  const [capabilities, setCapabilities] = useState<EngineCapabilities | null>(null);
  const [assetSummary, setAssetSummary] = useState<AssetSummary | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<AppPage>('dashboard');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const isScanningRef = useRef<boolean>(false);
  isScanningRef.current = isScanning;
  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const [scanProgress, setScanProgress] = useState<ScanProgressInfo>({
    progress: 0,
    scanned: 0,
    total: 0,
    found: 0
  });
  const [lastScanResult, setLastScanResult] = useState<ScanResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(startupError ?? null);

  const syncPostScan = useCallback(async () => {
    const [devs, net, evts, subs, nbrs, assets, snmp, caps] = await Promise.all([
      service.getDevices(),
      service.getNetworkInfo(),
      service.getEvents(),
      service.getSubnets ? service.getSubnets().catch(() => []) : Promise.resolve([]),
      service.getNeighbors ? service.getNeighbors().catch(() => null) : Promise.resolve(null),
      service.getAssetSummary ? service.getAssetSummary().catch(() => null) : Promise.resolve(null),
      service.getSnmpSnapshot ? service.getSnmpSnapshot().catch(() => null) : Promise.resolve(null),
      service.getCapabilities ? service.getCapabilities().catch(() => null) : Promise.resolve(null),
    ]);
    setDevices(devs);
    setNetworkInfo(net);
    setEvents(evts);
    setSubnets(subs);
    setNeighbors(nbrs);
    setAssetSummary(assets);
    if (snmp) setSnmpSnapshot(snmp);
    if (caps) setCapabilities(caps);
  }, [service]);

  const attachRunningScan = useCallback(
    async (scanId: string, initial?: { progress: number; scanned: number; total: number; found: number }) => {
      if (!service.resumeScan) return;
      setIsScanning(true);
      setActiveScanId(scanId);
      if (initial) {
        setScanProgress({
          progress: initial.progress,
          scanned: initial.scanned,
          total: initial.total,
          found: initial.found,
        });
      }
      try {
        const result = await service.resumeScan(scanId, (progress, scanned, total, found) => {
          setScanProgress({ progress, scanned, total, found });
        });
        setLastScanResult(result);
        await syncPostScan();
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Network scan encountered an error';
        setError(message);
      } finally {
        setIsScanning(false);
        setActiveScanId(null);
      }
    },
    [service, syncPostScan]
  );

  const loadData = useCallback(async () => {
    try {
      setError(null);
      await syncPostScan();
      if (service.getActiveScan && service.resumeScan && !isScanningRef.current) {
        const active = await service.getActiveScan().catch(() => null);
        if (active && !active.done) {
          void attachRunningScan(active.scanId, active);
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to query local network state';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [service, syncPostScan, attachRunningScan]);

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
    async (type: 'quick' | 'full' = 'quick', target = 'active'): Promise<ScanResult | null> => {
      if (isScanning) return null;
      setIsScanning(true);
      setError(null);
      setScanProgress({ progress: 0, scanned: 0, total: networkInfo?.totalAddresses || 254, found: 0 });

      try {
        const result = await service.scanNetwork(
          type,
          (progress, scanned, total, found) => {
            setScanProgress({ progress, scanned, total, found });
          },
          target,
          scanId => setActiveScanId(scanId)
        );
        setLastScanResult(result);
        await syncPostScan();
        return result;
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Network scan encountered an error';
        setError(message);
        return null;
      } finally {
        setIsScanning(false);
        setActiveScanId(null);
      }
    },
    [isScanning, service, networkInfo?.totalAddresses, syncPostScan]
  );

  const cancelScan = useCallback(async () => {
    if (!service.cancelScan) return;
    try {
      await service.cancelScan(activeScanId || undefined);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not cancel active scan';
      setError(message);
    }
  }, [service, activeScanId]);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    await loadData();
  }, [loadData]);

  const refreshSubnets = useCallback(async () => {
    if (!service.getSubnets) return;
    const list = await service.getSubnets();
    setSubnets(list);
  }, [service]);

  const createSubnet = useCallback(
    async (input: CreateSubnetInput): Promise<SubnetRecord> => {
      if (!service.createSubnet) throw new Error('Subnets API unavailable');
      const created = await service.createSubnet(input);
      const [subs, evts] = await Promise.all([
        service.getSubnets ? service.getSubnets() : Promise.resolve([]),
        service.getEvents(),
      ]);
      setSubnets(subs);
      setEvents(evts);
      return created;
    },
    [service]
  );

  const updateSubnet = useCallback(
    async (id: string, updates: UpdateSubnetInput) => {
      if (!service.updateSubnet) return;
      await service.updateSubnet(id, updates);
      if (service.getSubnets) {
        setSubnets(await service.getSubnets());
      }
    },
    [service]
  );

  const deleteSubnet = useCallback(
    async (id: string) => {
      if (!service.deleteSubnet) return;
      await service.deleteSubnet(id);
      if (service.getSubnets) {
        setSubnets(await service.getSubnets());
      }
    },
    [service]
  );

  const refreshNeighbors = useCallback(async () => {
    if (!service.getNeighbors) return;
    const snap = await service.getNeighbors();
    setNeighbors(snap);
  }, [service]);

  const addSnmpTarget = useCallback(
    async (input: CreateSnmpTargetInput) => {
      if (!service.addSnmpTarget || !service.getSnmpSnapshot) return;
      await service.addSnmpTarget(input);
      setSnmpSnapshot(await service.getSnmpSnapshot());
    },
    [service]
  );

  const deleteSnmpTarget = useCallback(
    async (id: string) => {
      if (!service.deleteSnmpTarget || !service.getSnmpSnapshot) return;
      await service.deleteSnmpTarget(id);
      setSnmpSnapshot(await service.getSnmpSnapshot());
    },
    [service]
  );

  const pollSnmpTargets = useCallback(async () => {
    if (!service.pollSnmpTargets) {
      return { reachableSwitches: 0, enrichedDevices: 0 };
    }
    const res = await service.pollSnmpTargets();
    setSnmpSnapshot(res.snapshot);
    await syncPostScan();
    return { reachableSwitches: res.reachableSwitches, enrichedDevices: res.enrichedDevices };
  }, [service, syncPostScan]);

  const updateDevice = useCallback(
    async (id: string, updates: Partial<Device>) => {
      try {
        const updated = await service.updateDevice(id, updates);
        setDevices(prev => prev.map(d => (d.id === id ? updated : d)));
        if (service.getAssetSummary) {
          service.getAssetSummary().then(setAssetSummary).catch(() => {});
        }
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
      const updated = await service.getDevice(id).catch(() => undefined);
      setDevices(prev =>
        prev.map(d => (d.id === id ? updated || { ...d, services: openPorts } : d))
      );
      return openPorts;
    },
    [service]
  );

  const auditDeviceSoftware = useCallback(
    async (id: string, request: SoftwareAuditRequest) => {
      if (!service.auditDeviceSoftware) {
        throw new Error('Software inventory auditing is not available in this mode.');
      }
      const res = await service.auditDeviceSoftware(id, request);
      setDevices(prev => prev.map(d => (d.id === id ? res.device : d)));
      await syncPostScan();
      return res.report;
    },
    [service, syncPostScan]
  );

  const clearHistory = useCallback(async () => {
    if (service.clearHistory) {
      await service.clearHistory();
    }
    await syncPostScan();
  }, [service, syncPostScan]);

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
        subnets,
        neighbors,
        snmpSnapshot,
        capabilities,
        assetSummary,
        selectedDevice,
        selectedDeviceId,
        activePage,
        isScanning,
        activeScanId,
        scanProgress,
        lastScanResult,
        isLoading,
        error,
        navigateTo,
        selectDevice,
        startScan,
        cancelScan,
        refresh,
        refreshSubnets,
        createSubnet,
        updateSubnet,
        deleteSubnet,
        refreshNeighbors,
        addSnmpTarget,
        deleteSnmpTarget,
        pollSnmpTargets,
        updateDevice,
        mergeDevices,
        pingDevice,
        wakeOnLan,
        scanDevicePorts,
        auditDeviceSoftware,
        clearHistory,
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

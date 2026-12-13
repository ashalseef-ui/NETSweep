import React from 'react';
import { useNetwork } from '../context/NetworkContext';
import { DeviceTable } from '../components/devices/DeviceTable';
import { TableLoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { ErrorState } from '../components/ui/ErrorState';
import { Radar, Radio, RotateCw } from 'lucide-react';

export const Devices: React.FC = () => {
  const {
    devices,
    networkInfo,
    selectDevice,
    startScan,
    isScanning,
    isLoading,
    error,
    clearError
  } = useNetwork();

  if (isLoading) {
    return <TableLoadingSkeleton />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={clearError} />;
  }

  const onlineCount = devices.filter(d => d.status === 'online').length;
  const offlineCount = devices.filter(d => d.status === 'offline').length;
  const newCount = devices.filter(d => d.isNew).length;

  if (devices.length === 0) {
    return (
      <div className="p-12 text-center max-w-md mx-auto min-h-[50vh] flex flex-col items-center justify-center">
        <Radio className="w-10 h-10 text-neutral-400 mb-3" />
        <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mb-1">
          No devices discovered yet
        </h3>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
          Run a live network scan on {networkInfo?.subnet || 'your active subnet'} to discover connected devices.
        </p>
        <button
          onClick={() => startScan('quick')}
          disabled={isScanning}
          className="px-4 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-semibold rounded flex items-center gap-2 hover:bg-neutral-800 dark:hover:bg-white transition-colors disabled:opacity-60"
        >
          {isScanning ? (
            <>
              <RotateCw className="w-3.5 h-3.5 animate-spin" />
              <span>Scanning...</span>
            </>
          ) : (
            <>
              <Radar className="w-3.5 h-3.5 text-emerald-500" />
              <span>Scan Subnet</span>
            </>
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 max-w-[1440px] mx-auto" style={{ padding: 'var(--nw-shell-pad)' }}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-lg font-bold font-[family-name:var(--font-display)] text-neutral-900 dark:text-neutral-100">
            Devices Inventory
          </h2>
          <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
            {devices.length} total · {onlineCount} online · {offlineCount} offline · {newCount} new
          </span>
          {networkInfo?.subnet && (
            <span className="text-xs font-mono text-neutral-400">
              ({networkInfo.subnet})
            </span>
          )}
        </div>
      </div>

      <DeviceTable
        devices={devices}
        onSelectDevice={dev => selectDevice(dev.id)}
        showControls={true}
        compact={false}
      />
    </div>
  );
};

import React, { useState } from 'react';
import { useNetwork } from '../../context/NetworkContext';
import { DeviceType, DeviceStatus } from '../../types/device';
import { DeviceTypeIcon } from '../../components/devices/DeviceTypeIcon';
import { DeviceStatusBadge } from '../../components/devices/DeviceStatusBadge';
import {
  Maximize2,
  Minimize2,
  X,
  ExternalLink,
  Activity,
  Zap,
  Terminal,
  Clock,
  Layers,
  Search,
  Grid,
  Plus
} from 'lucide-react';

export interface FloatingWindow {
  id: string;
  title: string;
  type: 'device-inspector' | 'subnet-monitor' | 'topology-map' | 'live-events';
  deviceId?: string;
  subnetCidr?: string;
  minimized?: boolean;
}

export const FloatingWindowManager: React.FC<{
  windows: FloatingWindow[];
  onClose: (id: string) => void;
  onToggleMinimize: (id: string) => void;
}> = ({ windows, onClose, onToggleMinimize }) => {
  const { devices, selectDevice, navigateTo } = useNetwork();

  if (windows.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-3 max-w-md w-full pointer-events-none">
      {windows.map(win => {
        const targetDevice = win.deviceId ? devices.find(d => d.id === win.deviceId) : null;
        return (
          <div
            key={win.id}
            className="nw-surface border border-neutral-300 dark:border-neutral-700 rounded-lg shadow-2xl overflow-hidden pointer-events-auto transition-all"
          >
            {/* Window Header */}
            <div className="px-3 py-2 bg-neutral-100 dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-neutral-900 dark:text-neutral-100 truncate">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="truncate">{win.title}</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => onToggleMinimize(win.id)}
                  className="p-1 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 rounded"
                  title={win.minimized ? 'Restore' : 'Minimize'}
                >
                  {win.minimized ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}
                </button>
                <button
                  onClick={() => onClose(win.id)}
                  className="p-1 text-neutral-500 hover:text-red-600 rounded"
                  title="Close window"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Window Body */}
            {!win.minimized && (
              <div className="p-3 max-h-80 overflow-y-auto text-xs space-y-2.5">
                {win.type === 'device-inspector' && targetDevice ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <DeviceTypeIcon type={targetDevice.type} className="w-4 h-4 text-emerald-600" />
                        <span className="font-bold text-neutral-900 dark:text-neutral-100">
                          {targetDevice.customAlias || targetDevice.name}
                        </span>
                      </div>
                      <DeviceStatusBadge status={targetDevice.status} isNew={targetDevice.isNew} />
                    </div>

                    <div className="grid grid-cols-2 gap-2 font-mono text-[11px] bg-neutral-50 dark:bg-neutral-900/60 p-2 rounded border border-neutral-200 dark:border-neutral-800">
                      <div>
                        <span className="text-neutral-400 block text-[10px]">IP ADDRESS</span>
                        <span className="text-neutral-800 dark:text-neutral-200">{targetDevice.ip}</span>
                      </div>
                      <div>
                        <span className="text-neutral-400 block text-[10px]">MAC</span>
                        <span className="text-neutral-800 dark:text-neutral-200">{targetDevice.mac}</span>
                      </div>
                      <div>
                        <span className="text-neutral-400 block text-[10px]">VENDOR</span>
                        <span className="text-neutral-800 dark:text-neutral-200 truncate">{targetDevice.vendor}</span>
                      </div>
                      <div>
                        <span className="text-neutral-400 block text-[10px]">LATENCY</span>
                        <span className="text-neutral-800 dark:text-neutral-200">{targetDevice.latencyMs ?? '—'} ms</span>
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        onClick={() => {
                          selectDevice(targetDevice.id);
                          navigateTo('device-details', targetDevice.id);
                        }}
                        className="px-2.5 py-1 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 rounded text-[11px] font-medium flex items-center gap-1 hover:opacity-90"
                      >
                        <span>Open Full Inspector</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-neutral-400 italic">Window active for {win.subnetCidr || 'Subnet'}</p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

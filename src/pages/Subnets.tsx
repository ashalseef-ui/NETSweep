import React, { useState } from 'react';
import { useNetwork } from '../context/NetworkContext';
import { SubnetRecord } from '../types/subnet';
import {
  Network,
  Plus,
  Radar,
  RotateCw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Layers,
  X,
  Power
} from 'lucide-react';

export const Subnets: React.FC = () => {
  const {
    subnets,
    devices,
    networkInfo,
    isScanning,
    startScan,
    createSubnet,
    updateSubnet,
    deleteSubnet,
    selectDevice,
    navigateTo
  } = useNetwork();

  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [cidr, setCidr] = useState('');
  const [vlanId, setVlanId] = useState('');
  const [gateway, setGateway] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedGridSubnetId, setSelectedGridSubnetId] = useState<string | null>(null);

  const activeGridSubnet: SubnetRecord | undefined =
    subnets.find(s => s.id === selectedGridSubnetId) || subnets[0];

  const handleAddSubnet = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!cidr.trim()) {
      setFormError('CIDR block is required (e.g. 10.20.30.0/24).');
      return;
    }
    setIsSubmitting(true);
    try {
      const created = await createSubnet({
        name: name.trim() || cidr.trim(),
        cidr: cidr.trim(),
        vlanId: vlanId.trim() || undefined,
        gateway: gateway.trim() || undefined,
        description: description.trim() || undefined,
        scanEnabled: true,
      });
      setSelectedGridSubnetId(created.id);
      setName('');
      setCidr('');
      setVlanId('');
      setGateway('');
      setDescription('');
      setShowAddForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add subnet.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleScanTarget = (target: string, type: 'quick' | 'full' = 'quick') => {
    navigateTo('scanner');
    startScan(type, target);
  };

  const enabledCount = subnets.filter(s => s.scanEnabled).length;
  const totalManagedHosts = subnets.reduce((acc, s) => acc + s.totalHosts, 0);

  // Derive /24 grid prefix for the selected subnet
  const gridPrefix = (() => {
    if (!activeGridSubnet) return '';
    const ipPart = activeGridSubnet.cidr.split('/')[0];
    if (!ipPart || !ipPart.includes('.')) return '';
    return ipPart.split('.').slice(0, 3).join('.') + '.';
  })();

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              Subnets &amp; VLAN IPAM
            </h2>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
              {subnets.length} subnets
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Manage auto-detected interface networks and additional routed VLANs ({totalManagedHosts.toLocaleString()} managed host slots).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowAddForm(v => !v)}
            className="px-3.5 py-2 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 text-xs font-semibold rounded border border-neutral-300 dark:border-neutral-700 transition-colors flex items-center gap-1.5"
          >
            {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5 text-emerald-500" />}
            <span>{showAddForm ? 'Cancel' : 'Add Subnet / VLAN'}</span>
          </button>

          <button
            onClick={() => handleScanTarget('all', 'quick')}
            disabled={isScanning || enabledCount === 0}
            className="px-4 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold rounded hover:bg-neutral-800 dark:hover:bg-white transition-colors flex items-center gap-2 shadow-xs disabled:opacity-50"
          >
            {isScanning ? (
              <>
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
                <span>Scanning...</span>
              </>
            ) : (
              <>
                <Radar className="w-3.5 h-3.5 text-emerald-500" />
                <span>Scan All Enabled ({enabledCount})</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Add Custom Subnet Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubnet}
          className="bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-2">
            <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
              Register Routed Subnet or VLAN
            </div>
            <span className="text-[11px] text-neutral-400">Supports IPv4 /20 through /32</span>
          </div>

          {formError && (
            <div className="p-2.5 rounded bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-medium text-neutral-500 block mb-1">
                Subnet Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Corp Servers VLAN"
                className="w-full p-2 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-neutral-500 block mb-1">
                IPv4 CIDR *
              </label>
              <input
                type="text"
                required
                value={cidr}
                onChange={e => setCidr(e.target.value)}
                placeholder="e.g. 10.20.30.0/24"
                className="w-full p-2 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 font-mono"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-neutral-500 block mb-1">
                VLAN ID (Optional)
              </label>
              <input
                type="text"
                value={vlanId}
                onChange={e => setVlanId(e.target.value)}
                placeholder="e.g. 20"
                className="w-full p-2 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 font-mono"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-neutral-500 block mb-1">
                Gateway IP (Optional)
              </label>
              <input
                type="text"
                value={gateway}
                onChange={e => setGateway(e.target.value)}
                placeholder="e.g. 10.20.30.1"
                className="w-full p-2 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 font-mono"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="text-[11px] font-medium text-neutral-500 block mb-1">
              Description / Notes
            </label>
            <input
              type="text"
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Routing zone, DHCP scope, or site notes"
              className="w-full p-2 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded transition-colors disabled:opacity-50"
            >
              {isSubmitting ? 'Adding...' : 'Save Subnet'}
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Subnets Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {subnets.length === 0 ? (
          <div className="md:col-span-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-10 text-center text-xs text-neutral-400">
            No active subnets detected yet. Add a custom subnet or connect to a network interface.
          </div>
        ) : (
          subnets.map(sub => {
            const isSelected = activeGridSubnet?.id === sub.id;
            return (
              <div
                key={sub.id}
                onClick={() => setSelectedGridSubnetId(sub.id)}
                className={`bg-white dark:bg-neutral-900 rounded-lg p-4 border transition-colors cursor-pointer space-y-3 shadow-xs ${
                  isSelected
                    ? 'border-emerald-500 dark:border-emerald-500 ring-1 ring-emerald-500/30'
                    : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Network className="w-4 h-4 text-emerald-500 shrink-0" />
                      <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 truncate">
                        {sub.name}
                      </h3>
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
                        {sub.cidr}
                      </span>
                      {sub.vlanId && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                          VLAN {sub.vlanId}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 truncate">
                      {sub.description || (sub.interfaceName ? `Interface ${sub.interfaceName}` : 'Configured routed subnet')}
                    </p>
                  </div>

                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded uppercase shrink-0 ${
                      sub.source === 'auto'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700'
                    }`}
                  >
                    {sub.source}
                  </span>
                </div>

                {/* IPAM stats */}
                <div className="grid grid-cols-4 gap-2 pt-1 text-xs">
                  <div>
                    <div className="text-[10px] uppercase text-neutral-400">Online</div>
                    <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {sub.onlineCount ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-neutral-400">Tracked</div>
                    <div className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                      {sub.deviceCount ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-neutral-400">Capacity</div>
                    <div className="font-mono font-semibold text-neutral-700 dark:text-neutral-300 tabular-nums">
                      {sub.totalHosts}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-neutral-400">Gateway</div>
                    <div className="font-mono text-neutral-700 dark:text-neutral-300 truncate">
                      {sub.gateway || '—'}
                    </div>
                  </div>
                </div>

                {/* Utilization Bar */}
                <div>
                  <div className="flex justify-between text-[10px] text-neutral-400 mb-1">
                    <span>IPAM Utilization</span>
                    <span className="font-mono">{sub.utilizationPercent ?? 0}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{ width: `${Math.max(sub.deviceCount ? 2 : 0, sub.utilizationPercent ?? 0)}%` }}
                    />
                  </div>
                </div>

                {/* Actions */}
                <div
                  className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-neutral-800 gap-2"
                  onClick={e => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleScanTarget(sub.id, 'quick')}
                      disabled={isScanning}
                      className="px-2.5 py-1 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-[11px] font-semibold rounded hover:bg-neutral-800 dark:hover:bg-white transition-colors flex items-center gap-1 disabled:opacity-50"
                    >
                      <Radar className="w-3 h-3 text-emerald-500" />
                      <span>Quick Scan</span>
                    </button>
                    <button
                      onClick={() => handleScanTarget(sub.id, 'full')}
                      disabled={isScanning}
                      className="px-2.5 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[11px] font-medium rounded hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 transition-colors disabled:opacity-50"
                    >
                      Full Scan
                    </button>
                  </div>

                  {sub.source === 'custom' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => updateSubnet(sub.id, { scanEnabled: !sub.scanEnabled })}
                        className={`p-1.5 rounded border text-xs transition-colors ${
                          sub.scanEnabled
                            ? 'border-emerald-300 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                            : 'border-neutral-200 dark:border-neutral-700 text-neutral-400'
                        }`}
                        title={sub.scanEnabled ? 'Included in Scan All' : 'Excluded from Scan All'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => deleteSubnet(sub.id)}
                        className="p-1.5 rounded border border-neutral-200 dark:border-neutral-700 text-neutral-400 hover:text-red-500 hover:border-red-300 transition-colors"
                        title="Remove custom subnet"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Selected Subnet IPv4 Allocation Heat Map */}
      {activeGridSubnet && gridPrefix && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg p-5 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-100 dark:border-neutral-800 pb-2">
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-500" />
                <span>IPAM Allocation Map — {activeGridSubnet.name} ({activeGridSubnet.cidr})</span>
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Visual /24 slice ({gridPrefix}1 — {gridPrefix}254). Click any populated cell to inspect that asset.
              </p>
            </div>
            {activeGridSubnet.lastScannedAt && (
              <span className="text-[11px] font-mono text-neutral-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                Scanned {new Date(activeGridSubnet.lastScannedAt).toLocaleTimeString()}
              </span>
            )}
          </div>

          <div className="grid grid-cols-16 sm:grid-cols-32 gap-1 p-3 bg-neutral-50 dark:bg-neutral-950/50 rounded border border-neutral-200 dark:border-neutral-800">
            {Array.from({ length: 254 }, (_, i) => {
              const octet = i + 1;
              const ipStr = `${gridPrefix}${octet}`;
              const matchedDevice = devices.find(d => d.ip === ipStr);
              const isLocalHost = networkInfo?.localIp === ipStr;
              const isGateway = activeGridSubnet.gateway === ipStr || networkInfo?.gateway === ipStr;

              return (
                <div
                  key={octet}
                  onClick={() => matchedDevice && selectDevice(matchedDevice.id)}
                  title={`${ipStr}${
                    matchedDevice
                      ? ` — ${matchedDevice.customAlias || matchedDevice.name} (${matchedDevice.status})`
                      : isLocalHost
                      ? ' (This Host)'
                      : isGateway
                      ? ' (Gateway)'
                      : ' (Available)'
                  }`}
                  className={`h-4 rounded-xs transition-colors ${
                    matchedDevice ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    isGateway
                      ? 'bg-amber-500'
                      : isLocalHost
                      ? 'bg-sky-500'
                      : matchedDevice?.status === 'online'
                      ? 'bg-emerald-500'
                      : matchedDevice?.status === 'offline'
                      ? 'bg-neutral-400 dark:bg-neutral-600'
                      : 'bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700'
                  }`}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

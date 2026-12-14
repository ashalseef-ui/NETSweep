import React, { useMemo, useState } from 'react';
import { useNetwork } from '../context/NetworkContext';
import { Device, DeviceAssetInfo } from '../types/device';
import { DeviceTypeIcon } from '../components/devices/DeviceTypeIcon';
import { AssetEditPanel } from '../components/assets/AssetEditPanel';
import {
  Briefcase,
  Download,
  Edit2,
  Search,
  ShieldCheck,
  AlertTriangle,
  HardDrive
} from 'lucide-react';

export const Assets: React.FC = () => {
  const {
    devices,
    subnets,
    assetSummary,
    service,
    updateDevice,
    selectDevice
  } = useNetwork();

  const [search, setSearch] = useState('');
  const [subnetFilter, setSubnetFilter] = useState<string>('all');
  const [criticalityFilter, setCriticalityFilter] = useState<string>('all');
  const [auditFilter, setAuditFilter] = useState<string>('all');
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter(d => {
      const a = d.asset || {};
      if (subnetFilter !== 'all' && d.subnetCidr !== subnetFilter) return false;
      if (criticalityFilter !== 'all' && (a.criticality || 'standard') !== criticalityFilter) return false;
      if (auditFilter !== 'all' && (a.auditStatus || 'pending') !== auditFilter) return false;
      if (!q) return true;
      return (
        (d.customAlias || d.name).toLowerCase().includes(q) ||
        d.ip.toLowerCase().includes(q) ||
        d.mac.toLowerCase().includes(q) ||
        (a.assetTag || '').toLowerCase().includes(q) ||
        (a.owner || '').toLowerCase().includes(q) ||
        (a.department || '').toLowerCase().includes(q) ||
        (a.location || '').toLowerCase().includes(q) ||
        (a.serialNumber || d.hardware?.serialNumber || '').toLowerCase().includes(q) ||
        (a.model || d.hardware?.model || '').toLowerCase().includes(q) ||
        (d.hardware?.make || d.vendor || '').toLowerCase().includes(q)
      );
    });
  }, [devices, search, subnetFilter, criticalityFilter, auditFilter]);

  const handleSaveAsset = async (asset: DeviceAssetInfo, vlanId?: string) => {
    if (!editingDevice) return;
    await updateDevice(editingDevice.id, { asset, vlanId });
    setEditingDevice(null);
  };

  const csvUrl = service.getAssetsExportUrl?.('csv') || '/v1/assets/export?format=csv';
  const jsonUrl = service.getAssetsExportUrl?.('json') || '/v1/assets/export?format=json';

  return (
    <div className="space-y-3.5 max-w-[1440px] mx-auto" style={{ padding: 'var(--nw-shell-pad)' }}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              IT Asset Management
            </h2>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
              {devices.length} assets
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Local CMDB tracking asset tags, owners, physical rack/port mappings, static IPs, and warranty lifecycles.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={csvUrl}
            download="seefscan-assets.csv"
            className="px-3.5 py-2 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 text-xs font-semibold rounded border border-neutral-300 dark:border-neutral-700 transition-colors inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            <span>Export CSV</span>
          </a>
          <a
            href={jsonUrl}
            download="seefscan-assets.json"
            className="px-3.5 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold rounded hover:bg-neutral-800 dark:hover:bg-white transition-colors inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </a>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">Tagged</div>
          <div className="text-lg font-bold font-mono text-neutral-900 dark:text-neutral-100 tabular-nums">
            {assetSummary?.taggedAssets ?? 0}
          </div>
          <div className="text-[10px] text-neutral-400">of {devices.length} devices</div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">Verified Audit</div>
          <div className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
            {assetSummary?.verifiedAssets ?? 0}
          </div>
          <div className="text-[10px] text-neutral-400">
            {assetSummary?.pendingAssets ?? 0} pending
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">Critical / High</div>
          <div className="text-lg font-bold font-mono text-amber-600 dark:text-amber-400 tabular-nums">
            {assetSummary?.criticalAssets ?? 0}
          </div>
          <div className="text-[10px] text-neutral-400">tier-1 infra</div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">Static / Reserved</div>
          <div className="text-lg font-bold font-mono text-sky-600 dark:text-sky-400 tabular-nums">
            {assetSummary?.staticIpAssets ?? 0}
          </div>
          <div className="text-[10px] text-neutral-400">managed IPs</div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">Flagged</div>
          <div className={`text-lg font-bold font-mono tabular-nums ${(assetSummary?.flaggedAssets ?? 0) > 0 ? 'text-red-500' : 'text-neutral-700 dark:text-neutral-300'}`}>
            {assetSummary?.flaggedAssets ?? 0}
          </div>
          <div className="text-[10px] text-neutral-400">review needed</div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">Warranty Alerts</div>
          <div className={`text-lg font-bold font-mono tabular-nums ${(assetSummary?.expiredWarranties ?? 0) + (assetSummary?.expiringWarranties ?? 0) > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-700 dark:text-neutral-300'}`}>
            {(assetSummary?.expiredWarranties ?? 0) + (assetSummary?.expiringWarranties ?? 0)}
          </div>
          <div className="text-[10px] text-neutral-400">
            {assetSummary?.expiredWarranties ?? 0} expired
          </div>
        </div>
      </div>

      {/* Inline Asset Editor */}
      {editingDevice && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-neutral-500">
            Editing Asset: <span className="text-neutral-900 dark:text-neutral-100">{editingDevice.customAlias || editingDevice.name}</span> ({editingDevice.ip})
          </div>
          <AssetEditPanel
            device={editingDevice}
            defaultEditing={true}
            onSave={handleSaveAsset}
            onCancel={() => setEditingDevice(null)}
          />
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-56 max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search tag, owner, location, serial, IP..."
            className="w-full bg-white dark:bg-neutral-800 text-xs text-neutral-900 dark:text-neutral-100 pl-8 pr-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 focus:outline-hidden"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={subnetFilter}
            onChange={e => setSubnetFilter(e.target.value)}
            className="bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded px-2.5 py-1.5 text-neutral-800 dark:text-neutral-200"
          >
            <option value="all">All Subnets</option>
            {subnets.map(s => (
              <option key={s.id} value={s.cidr}>
                {s.name} ({s.cidr})
              </option>
            ))}
          </select>

          <select
            value={criticalityFilter}
            onChange={e => setCriticalityFilter(e.target.value)}
            className="bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded px-2.5 py-1.5 text-neutral-800 dark:text-neutral-200"
          >
            <option value="all">All Criticality</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="standard">Standard</option>
            <option value="low">Low</option>
          </select>

          <select
            value={auditFilter}
            onChange={e => setAuditFilter(e.target.value)}
            className="bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded px-2.5 py-1.5 text-neutral-800 dark:text-neutral-200"
          >
            <option value="all">All Audit States</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending</option>
            <option value="flagged">Flagged</option>
          </select>
        </div>
      </div>

      {/* Asset Table */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md overflow-hidden shadow-xs">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-neutral-400">
            <Briefcase className="w-8 h-8 mx-auto text-neutral-300 dark:text-neutral-600 mb-2" />
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              No assets match your filters
            </p>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Scan a subnet to discover hosts, then assign asset tags, owners, and rack/port metadata.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 dark:bg-neutral-800/70 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400 uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Asset Tag</th>
                  <th className="py-2.5 px-3">Device &amp; Model</th>
                  <th className="py-2.5 px-3">IP / Assignment</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">Subnet / VLAN</th>
                  <th className="py-2.5 px-3">Owner / Dept</th>
                  <th className="py-2.5 px-3 hidden lg:table-cell">Location / Port</th>
                  <th className="py-2.5 px-3">Criticality</th>
                  <th className="py-2.5 px-3">Audit</th>
                  <th className="py-2.5 px-3 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {filtered.map(dev => {
                  const a = dev.asset || {};
                  const crit = a.criticality || 'standard';
                  const audit = a.auditStatus || 'pending';
                  return (
                    <tr
                      key={dev.id}
                      onClick={() => selectDevice(dev.id)}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-2 px-3 font-mono font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                        {a.assetTag || <span className="text-neutral-400 font-normal">Untagged</span>}
                      </td>

                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5 font-semibold text-neutral-900 dark:text-neutral-100">
                          <DeviceTypeIcon type={dev.type} className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                          <span className="truncate max-w-44">{dev.customAlias || dev.name}</span>
                        </div>
                        <div className="text-[11px] text-neutral-400 truncate max-w-44">
                          {[a.model || dev.hardware?.model, a.serialNumber || dev.hardware?.serialNumber].filter(Boolean).join(' · ') || dev.hardware?.make || dev.vendor}
                        </div>
                      </td>

                      <td className="py-2 px-3 font-mono whitespace-nowrap">
                        <div className="text-neutral-800 dark:text-neutral-200">{dev.ip}</div>
                        <div className="text-[10px] text-neutral-400 uppercase">
                          {a.ipAssignment || 'dhcp'}
                        </div>
                      </td>

                      <td className="py-2 px-3 font-mono text-[11px] text-neutral-600 dark:text-neutral-400 hidden md:table-cell whitespace-nowrap">
                        <div>{dev.subnetCidr || '—'}</div>
                        {(dev.vlanId || a.vlanId) && (
                          <span className="text-[10px] text-sky-600 dark:text-sky-400">
                            VLAN {dev.vlanId || a.vlanId}
                          </span>
                        )}
                      </td>

                      <td className="py-2 px-3">
                        <div className="text-neutral-800 dark:text-neutral-200 truncate max-w-36">
                          {a.owner || '—'}
                        </div>
                        <div className="text-[11px] text-neutral-400 truncate max-w-36">
                          {a.department || ''}
                        </div>
                      </td>

                      <td className="py-2 px-3 hidden lg:table-cell">
                        <div className="text-neutral-700 dark:text-neutral-300 truncate max-w-40">
                          {[a.location, a.rack].filter(Boolean).join(' / ') || '—'}
                        </div>
                        {a.switchPort && (
                          <div className="font-mono text-[10px] text-neutral-400">{a.switchPort}</div>
                        )}
                      </td>

                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded uppercase border ${
                            crit === 'critical'
                              ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                              : crit === 'high'
                              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700'
                          }`}
                        >
                          {crit}
                        </span>
                      </td>

                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-[11px] capitalize">
                          {audit === 'verified' ? (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                          ) : audit === 'flagged' ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                          ) : (
                            <HardDrive className="w-3.5 h-3.5 text-neutral-400" />
                          )}
                          <span>{audit}</span>
                        </span>
                      </td>

                      <td className="py-2 px-3 text-right" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => setEditingDevice(dev)}
                          className="p-1.5 rounded bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 transition-colors"
                          title="Edit asset details"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

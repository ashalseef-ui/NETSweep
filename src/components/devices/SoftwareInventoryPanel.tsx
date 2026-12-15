import React, { useMemo, useState } from 'react';
import {
  Package,
  ShieldCheck,
  ShieldAlert,
  Terminal,
  Search,
  RotateCw,
  KeyRound,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import type {
  Device,
  SoftwareAuditProtocol,
  SoftwareAuditRequest,
} from '../../types/device';

interface SoftwareInventoryPanelProps {
  device: Device;
  onRunAudit: (deviceId: string, request: SoftwareAuditRequest) => Promise<unknown>;
}

export const SoftwareInventoryPanel: React.FC<SoftwareInventoryPanelProps> = ({
  device,
  onRunAudit,
}) => {
  const defaultProtocol: SoftwareAuditProtocol = device.isLocalHost
    ? 'local'
    : device.services?.some(s => s.port === 5985 || s.port === 5986 || s.port === 445 || s.port === 135)
    ? 'winrm'
    : 'ssh';

  const [showAuditForm, setShowAuditForm] = useState(false);
  const [protocol, setProtocol] = useState<SoftwareAuditProtocol>(defaultProtocol);
  const [port, setPort] = useState<string>(
    defaultProtocol === 'winrm' ? '5985' : defaultProtocol === 'ssh' ? '22' : ''
  );
  const [useTls, setUseTls] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [authMethod, setAuthMethod] = useState<'password' | 'key'>('password');
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'packages' | 'patches'>('packages');
  const [searchQuery, setSearchQuery] = useState('');
  const [licenseFilter, setLicenseFilter] = useState<'all' | 'licensed' | 'open-source' | 'flagged'>('all');

  const report = device.softwareInventory;

  const handleProtocolChange = (next: SoftwareAuditProtocol) => {
    setProtocol(next);
    setAuditError(null);
    if (next === 'ssh') {
      setPort('22');
      setUseTls(false);
    } else if (next === 'winrm' || next === 'wmi') {
      setPort(useTls ? '5986' : '5985');
      setAuthMethod('password');
    } else {
      setPort('');
    }
  };

  const handleRunAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuditError(null);
    setIsAuditing(true);
    try {
      const parsedPort = port.trim() ? Number(port.trim()) : undefined;
      await onRunAudit(device.id, {
        protocol,
        port: parsedPort,
        username: protocol === 'local' ? undefined : username.trim(),
        password: protocol === 'local' || authMethod === 'key' ? undefined : password,
        privateKey: protocol === 'ssh' && authMethod === 'key' ? privateKey : undefined,
        useTls: protocol === 'winrm' || protocol === 'wmi' ? useTls : undefined,
      });
      setPassword('');
      setPrivateKey('');
      setShowAuditForm(false);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Software audit failed.');
    } finally {
      setIsAuditing(false);
    }
  };

  const filteredPackages = useMemo(() => {
    if (!report) return [];
    const q = searchQuery.trim().toLowerCase();
    return report.packages.filter(pkg => {
      if (licenseFilter !== 'all' && pkg.licenseStatus !== licenseFilter) return false;
      if (!q) return true;
      return (
        pkg.name.toLowerCase().includes(q) ||
        pkg.version.toLowerCase().includes(q) ||
        (pkg.publisher || '').toLowerCase().includes(q)
      );
    });
  }, [report, searchQuery, licenseFilter]);

  const filteredPatches = useMemo(() => {
    if (!report) return [];
    const q = searchQuery.trim().toLowerCase();
    return report.patches.filter(p => {
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        (p.title || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
  }, [report, searchQuery]);

  const complianceBadge = useMemo(() => {
    if (!report) return null;
    if (report.complianceStatus === 'compliant') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
          <ShieldCheck className="w-3 h-3" />
          Compliant
        </span>
      );
    }
    if (report.complianceStatus === 'updates-pending') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
          <Clock className="w-3 h-3" />
          {report.pendingUpdatesCount} Updates Pending
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
        <ShieldAlert className="w-3 h-3" />
        Review Needed
      </span>
    );
  }, [report]);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-4 space-y-4 transition-colors">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 dark:border-neutral-800 pb-2.5">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-neutral-500" />
          <span className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
            Installed Software, Packages &amp; Patch Compliance
          </span>
          {complianceBadge}
        </div>

        <div className="flex items-center gap-2">
          {device.isLocalHost && (
            <button
              type="button"
              disabled={isAuditing}
              onClick={async () => {
                setAuditError(null);
                setIsAuditing(true);
                try {
                  await onRunAudit(device.id, { protocol: 'local' });
                } catch (err) {
                  setAuditError(err instanceof Error ? err.message : 'Local software audit failed.');
                } finally {
                  setIsAuditing(false);
                }
              }}
              className="px-2.5 py-1 text-[11px] font-medium rounded border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {isAuditing && protocol === 'local' ? (
                <RotateCw className="w-3 h-3 animate-spin" />
              ) : (
                <Terminal className="w-3 h-3" />
              )}
              <span>Audit Local Host</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAuditForm(v => !v)}
            className="px-2.5 py-1 text-[11px] font-semibold rounded text-white nw-accent-bg hover:opacity-90 flex items-center gap-1.5 transition-opacity"
          >
            <KeyRound className="w-3 h-3" />
            <span>{showAuditForm ? 'Close Audit Form' : report ? 'Re-Audit via SSH / WinRM' : 'Audit via SSH / WinRM'}</span>
          </button>
        </div>
      </div>

      {auditError && !showAuditForm && (
        <div className="p-2.5 rounded bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{auditError}</span>
        </div>
      )}

      {showAuditForm && (
        <form
          onSubmit={handleRunAudit}
          className="p-3.5 rounded bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700/80 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(['ssh', 'winrm', 'wmi', ...(device.isLocalHost ? ['local' as const] : [])] as SoftwareAuditProtocol[]).map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleProtocolChange(p)}
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                    protocol === p
                      ? 'nw-accent-bg text-white border-transparent'
                      : 'bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  {p === 'ssh'
                    ? 'SSH (Linux / macOS)'
                    : p === 'winrm'
                    ? 'WinRM (Windows)'
                    : p === 'wmi'
                    ? 'WMI over WinRM'
                    : 'Local Host'}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Credentials are used in memory only and never stored on disk.
            </span>
          </div>

          {protocol !== 'local' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder={protocol === 'ssh' ? 'ubuntu / root / admin' : 'Administrator'}
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Port
                </label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={e => setPort(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-mono"
                />
              </div>

              {protocol === 'ssh' ? (
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Auth Method
                  </label>
                  <select
                    value={authMethod}
                    onChange={e => setAuthMethod(e.target.value as 'password' | 'key')}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
                  >
                    <option value="password">Password</option>
                    <option value="key">SSH Private Key</option>
                  </select>
                </div>
              ) : (
                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useTls}
                      onChange={e => {
                        const checked = e.target.checked;
                        setUseTls(checked);
                        setPort(checked ? '5986' : '5985');
                      }}
                      className="rounded border-neutral-300"
                    />
                    <span>Use HTTPS (TLS 5986)</span>
                  </label>
                </div>
              )}

              {protocol === 'ssh' && authMethod === 'key' ? (
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Private Key (PEM / OpenSSH)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={privateKey}
                    onChange={e => setPrivateKey(e.target.value)}
                    placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 font-mono"
                  />
                </div>
              ) : (
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter password for on-demand audit"
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
                  />
                </div>
              )}
            </div>
          )}

          {auditError && (
            <div className="p-2 rounded bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
              {auditError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAuditForm(false)}
              className="px-3 py-1.5 text-xs rounded border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isAuditing}
              className="px-3.5 py-1.5 text-xs font-semibold rounded text-white nw-accent-bg hover:opacity-90 flex items-center gap-1.5 disabled:opacity-50"
            >
              {isAuditing && <RotateCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{isAuditing ? 'Auditing...' : 'Run Software Audit'}</span>
            </button>
          </div>
        </form>
      )}

      {!report ? (
        <div className="p-4 rounded bg-neutral-50 dark:bg-neutral-800/40 border border-dashed border-neutral-200 dark:border-neutral-700 text-center space-y-1">
          <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
            No authenticated software inventory recorded yet.
          </p>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Use SSH (dpkg / rpm / apk / brew) or WinRM / WMI (Windows programs &amp; hotfixes) to inspect installed software and patch compliance.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-800">
              <div className="text-[10px] text-neutral-500 uppercase">Installed Apps</div>
              <div className="text-sm font-bold font-mono text-neutral-900 dark:text-neutral-100 mt-0.5">
                {report.totalPackages}
              </div>
              <div className="text-[10px] text-neutral-400 font-mono">
                via {report.packageManager || report.protocol.toUpperCase()}
              </div>
            </div>

            <div className="p-2.5 rounded bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-800">
              <div className="text-[10px] text-neutral-500 uppercase">OS / Build</div>
              <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 mt-0.5 truncate">
                {report.osName || device.os || 'Unknown OS'}
              </div>
              <div className="text-[10px] text-neutral-400 font-mono truncate">
                {report.kernelOrBuild || report.osVersion || '—'}
              </div>
            </div>

            <div className="p-2.5 rounded bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-800">
              <div className="text-[10px] text-neutral-500 uppercase">Patches / Updates</div>
              <div className="text-sm font-bold font-mono text-neutral-900 dark:text-neutral-100 mt-0.5">
                {report.installedPatchesCount > 0
                  ? `${report.installedPatchesCount} installed`
                  : `${report.pendingUpdatesCount} pending`}
              </div>
              <div className="text-[10px] text-neutral-400">
                {report.pendingUpdatesCount > 0 ? 'Patch cycle advised' : 'Up to date'}
              </div>
            </div>

            <div className="p-2.5 rounded bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-800">
              <div className="text-[10px] text-neutral-500 uppercase">Last Audited</div>
              <div className="text-xs font-mono text-neutral-900 dark:text-neutral-100 mt-0.5">
                {new Date(report.auditedAt).toLocaleString()}
              </div>
              <div className="text-[10px] text-neutral-400 uppercase font-mono">
                {report.protocol}
              </div>
            </div>
          </div>

          {report.notes && (
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 italic">
              {report.notes}
            </div>
          )}

          {/* Filter & Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('packages')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  activeTab === 'packages'
                    ? 'nw-accent-bg text-white'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                }`}
              >
                Packages ({report.packages.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('patches')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  activeTab === 'patches'
                    ? 'nw-accent-bg text-white'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                }`}
              >
                Patches &amp; Updates ({report.patches.length})
              </button>
            </div>

            <div className="flex items-center gap-2">
              {activeTab === 'packages' && (
                <select
                  value={licenseFilter}
                  onChange={e => setLicenseFilter(e.target.value as typeof licenseFilter)}
                  className="px-2 py-1 text-xs rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300"
                >
                  <option value="all">All Licenses</option>
                  <option value="licensed">Commercial / Licensed</option>
                  <option value="open-source">Open Source</option>
                  <option value="flagged">Flagged / Review</option>
                </select>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Filter packages or KB..."
                  className="pl-7 pr-2.5 py-1 text-xs rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 w-44 sm:w-56"
                />
              </div>
            </div>
          </div>

          {/* Data Table */}
          {activeTab === 'packages' ? (
            <div className="max-h-72 overflow-y-auto border border-neutral-200 dark:border-neutral-800 rounded">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-neutral-50 dark:bg-neutral-800/80 sticky top-0 text-[10px] uppercase text-neutral-500">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Application / Package</th>
                    <th className="py-2 px-3 font-semibold">Version</th>
                    <th className="py-2 px-3 font-semibold hidden sm:table-cell">Publisher / Arch</th>
                    <th className="py-2 px-3 font-semibold text-right">License / Posture</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono text-[11px]">
                  {filteredPackages.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-neutral-400 font-sans">
                        No matching packages found.
                      </td>
                    </tr>
                  ) : (
                    filteredPackages.map((pkg, idx) => (
                      <tr key={`${pkg.name}-${pkg.version}-${idx}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                        <td className="py-1.5 px-3 text-neutral-900 dark:text-neutral-100 font-sans font-medium">
                          {pkg.name}
                        </td>
                        <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-300">
                          {pkg.version}
                        </td>
                        <td className="py-1.5 px-3 text-neutral-500 dark:text-neutral-400 font-sans hidden sm:table-cell">
                          {pkg.publisher || pkg.architecture || pkg.source || '—'}
                        </td>
                        <td className="py-1.5 px-3 text-right font-sans">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${
                              pkg.licenseStatus === 'flagged'
                                ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                                : pkg.licenseStatus === 'licensed'
                                ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                                : pkg.licenseStatus === 'open-source'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'bg-neutral-500/10 text-neutral-500'
                            }`}
                          >
                            {pkg.licenseStatus || 'unknown'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto border border-neutral-200 dark:border-neutral-800 rounded">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-neutral-50 dark:bg-neutral-800/80 sticky top-0 text-[10px] uppercase text-neutral-500">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Patch / Package ID</th>
                    <th className="py-2 px-3 font-semibold">Details</th>
                    <th className="py-2 px-3 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono text-[11px]">
                  {filteredPatches.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-4 text-center text-neutral-400 font-sans">
                        No patches or pending updates recorded.
                      </td>
                    </tr>
                  ) : (
                    filteredPatches.map((patch, idx) => (
                      <tr key={`${patch.id}-${idx}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                        <td className="py-1.5 px-3 text-neutral-900 dark:text-neutral-100 font-semibold">
                          {patch.id}
                        </td>
                        <td className="py-1.5 px-3 text-neutral-600 dark:text-neutral-300 font-sans">
                          {patch.title || patch.description || patch.installedOn || '—'}
                        </td>
                        <td className="py-1.5 px-3 text-right font-sans">
                          {patch.status === 'installed' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-[10px] font-medium">
                              <CheckCircle2 className="w-3 h-3" /> Installed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 text-[10px] font-medium">
                              <Clock className="w-3 h-3" /> Pending
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

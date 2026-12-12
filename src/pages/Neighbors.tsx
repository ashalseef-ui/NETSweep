import React, { useMemo, useState } from 'react';
import { useNetwork } from '../context/NetworkContext';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  GitFork,
  RotateCw,
  Search,
  ShieldAlert,
  Waypoints
} from 'lucide-react';

export const Neighbors: React.FC = () => {
  const { neighbors, refreshNeighbors, pingDevice, selectDevice } = useNetwork();
  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState<'all' | 'IPv4' | 'IPv6'>('all');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pingFeedback, setPingFeedback] = useState<Record<string, string>>({});

  const entries = neighbors?.neighbors || [];
  const conflicts = neighbors?.conflicts || [];

  const availableStates = useMemo(() => {
    const s = new Set<string>();
    entries.forEach(e => s.add(e.state));
    return Array.from(s).sort();
  }, [entries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter(n => {
      if (familyFilter !== 'all' && n.family !== familyFilter) return false;
      if (stateFilter !== 'all' && n.state !== stateFilter) return false;
      if (!q) return true;
      return (
        n.ip.toLowerCase().includes(q) ||
        n.mac.toLowerCase().includes(q) ||
        n.vendor.toLowerCase().includes(q) ||
        n.interfaceName.toLowerCase().includes(q) ||
        (n.hostname || '').toLowerCase().includes(q) ||
        (n.deviceName || '').toLowerCase().includes(q)
      );
    });
  }, [entries, familyFilter, stateFilter, search]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshNeighbors();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handlePing = async (ip: string) => {
    setPingFeedback(prev => ({ ...prev, [ip]: '...' }));
    try {
      const res = await pingDevice(ip);
      setPingFeedback(prev => ({
        ...prev,
        [ip]: res.success ? `${res.latencyMs} ms` : 'Timeout',
      }));
    } catch {
      setPingFeedback(prev => ({ ...prev, [ip]: 'Error' }));
    }
  };

  const ipv4Count = entries.filter(e => e.family === 'IPv4').length;
  const ipv6Count = entries.filter(e => e.family === 'IPv6').length;
  const gatewayOrHopCount = entries.filter(e => e.hopType !== 'direct-l2').length;

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              Live Neighbor Devices
            </h2>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
              {entries.length} entries
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Live Layer-2 ARP, IPv6 NDP neighbor cache, and Layer-3 routing next-hops observed across host interfaces.
          </p>
        </div>

        <button
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="px-4 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold rounded hover:bg-neutral-800 dark:hover:bg-white transition-colors flex items-center gap-2 shadow-xs disabled:opacity-50"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isRefreshing ? 'Refreshing...' : 'Refresh Neighbor Cache'}</span>
        </button>
      </div>

      {/* Conflict Alert Banner */}
      {conflicts.length > 0 && (
        <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-red-800 dark:text-red-300">
            <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
            <span>ARP / Neighbor Conflict Detected ({conflicts.length})</span>
          </div>
          {conflicts.map(c => (
            <div key={c.ip} className="text-xs text-red-700 dark:text-red-300 font-mono">
              {c.ip}: {c.macs.join(' vs ')} — <span className="font-sans">{c.reason}</span>
            </div>
          ))}
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">IPv4 ARP</div>
          <div className="text-lg font-bold font-mono text-neutral-900 dark:text-neutral-100 tabular-nums">
            {ipv4Count}
          </div>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">IPv6 NDP</div>
          <div className="text-lg font-bold font-mono text-neutral-900 dark:text-neutral-100 tabular-nums">
            {ipv6Count}
          </div>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">Gateways &amp; Hops</div>
          <div className="text-lg font-bold font-mono text-amber-600 dark:text-amber-400 tabular-nums">
            {gatewayOrHopCount}
          </div>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-3">
          <div className="text-[10px] uppercase font-semibold text-neutral-400">Conflicts</div>
          <div className={`text-lg font-bold font-mono tabular-nums ${conflicts.length > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {conflicts.length}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-52 max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search neighbor IP, MAC, vendor, adapter..."
            className="w-full bg-white dark:bg-neutral-800 text-xs text-neutral-900 dark:text-neutral-100 pl-8 pr-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 focus:outline-hidden"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded border border-neutral-200 dark:border-neutral-700">
            {(['all', 'IPv4', 'IPv6'] as const).map(fam => (
              <button
                key={fam}
                onClick={() => setFamilyFilter(fam)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                  familyFilter === fam
                    ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-xs'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                {fam === 'all' ? 'All Families' : fam}
              </button>
            ))}
          </div>

          <select
            value={stateFilter}
            onChange={e => setStateFilter(e.target.value)}
            className="bg-white dark:bg-neutral-800 text-xs border border-neutral-300 dark:border-neutral-700 rounded px-2.5 py-1.5 text-neutral-800 dark:text-neutral-200"
          >
            <option value="all">All Kernel States</option>
            {availableStates.map(st => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Neighbors Table */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md overflow-hidden shadow-xs">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-neutral-400">
            <Waypoints className="w-8 h-8 mx-auto text-neutral-300 dark:text-neutral-600 mb-2" />
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              No matching OS neighbor entries
            </p>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Run a subnet scan or refresh the neighbor cache to populate live L2/L3 peers.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 dark:bg-neutral-800/70 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400 uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Neighbor IP</th>
                  <th className="py-2.5 px-3">Hardware MAC</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">Vendor</th>
                  <th className="py-2.5 px-3">Adapter</th>
                  <th className="py-2.5 px-3">State</th>
                  <th className="py-2.5 px-3 hidden sm:table-cell">Role</th>
                  <th className="py-2.5 px-3">Linked Asset</th>
                  <th className="py-2.5 px-3 text-right">Probe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {filtered.map(n => {
                  const hasConflict = conflicts.some(c => c.ip === n.ip);
                  return (
                    <tr key={n.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{n.ip}</span>
                          {hasConflict && (
                            <span title="IP/MAC Conflict" className="inline-flex items-center">
                              <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-normal text-neutral-400">
                          {n.family} · {n.discoverySource}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 font-mono text-[11px] text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                        <div>{n.mac}</div>
                        {n.isRandomizedMac && (
                          <span className="text-[10px] text-purple-600 dark:text-purple-400">Private MAC</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-neutral-600 dark:text-neutral-400 hidden md:table-cell truncate max-w-44">
                        {n.vendor}
                      </td>

                      <td className="py-2.5 px-3 font-mono text-[11px] text-neutral-500">
                        {n.interfaceName}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                            n.state === 'REACHABLE' || n.state === 'PERMANENT' || n.state === 'STATIC'
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                              : n.state === 'STALE' || n.state === 'DELAY'
                              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700'
                          }`}
                        >
                          {n.state}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 hidden sm:table-cell whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-[11px] text-neutral-700 dark:text-neutral-300">
                          <GitFork className="w-3 h-3 text-neutral-400" />
                          {n.isGateway ? 'Gateway' : n.hopType === 'route-hop' ? 'Route Hop' : 'Direct L2'}
                        </span>
                      </td>

                      <td className="py-2.5 px-3">
                        {n.deviceId ? (
                          <button
                            onClick={() => selectDevice(n.deviceId!)}
                            className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                          >
                            <span>{n.deviceName || n.hostname || n.ip}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="text-neutral-400 text-[11px]">{n.hostname || 'Uninventoried'}</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {n.family === 'IPv4' ? (
                          <button
                            onClick={() => handlePing(n.ip)}
                            className="px-2 py-1 rounded bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-[11px] font-mono text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 inline-flex items-center gap-1"
                          >
                            <Activity className="w-3 h-3 text-emerald-500" />
                            <span>{pingFeedback[n.ip] || 'Ping'}</span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-neutral-400">NDP</span>
                        )}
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

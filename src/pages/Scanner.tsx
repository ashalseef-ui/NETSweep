import React, { useState } from 'react';
import { useNetwork } from '../context/NetworkContext';
import {
  Radar,
  RotateCw,
  CheckCircle2,
  ArrowRight,
  Radio,
  Square,
  AlertTriangle,
  Info,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

export const Scanner: React.FC = () => {
  const {
    networkInfo,
    subnets,
    isScanning,
    scanProgress,
    lastScanResult,
    startScan,
    cancelScan,
    navigateTo,
  } = useNetwork();

  const [scanType, setScanType] = useState<'quick' | 'full'>('quick');
  const [scanTarget, setScanTarget] = useState<string>('active');
  const [isCancelling, setIsCancelling] = useState(false);
  const [showDocs, setShowDocs] = useState(false);

  const handleStartScan = () => {
    setIsCancelling(false);
    startScan(scanType, scanTarget);
  };

  const handleCancelScan = async () => {
    setIsCancelling(true);
    await cancelScan();
  };

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto" style={{ padding: 'var(--nw-shell-pad)' }}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              Network Scanner
            </h2>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
              {networkInfo?.subnet || 'Detecting...'}
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            ICMP sweep + ARP cache merge on local subnets, TCP fallback for ICMP-blocking hosts, and routed VLAN discovery.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isScanning && (
            <button
              onClick={handleCancelScan}
              disabled={isCancelling}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded transition-colors flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>{isCancelling ? 'Cancelling...' : 'Cancel Scan'}</span>
            </button>
          )}
          <button
            onClick={handleStartScan}
            disabled={isScanning}
            className="px-5 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold rounded hover:bg-neutral-800 dark:hover:bg-white transition-colors flex items-center gap-2 shadow-xs disabled:opacity-50"
          >
            {isScanning ? (
              <>
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
                <span>Scanning Subnet...</span>
              </>
            ) : (
              <>
                <Radar className="w-3.5 h-3.5 text-emerald-500" />
                <span>Scan Network</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Split: Discovery Options (Left) + Live Execution / Result (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Scan Options */}
        <div className="lg:col-span-7 nw-surface border p-4 space-y-3 shadow-xs transition-colors flex flex-col justify-between">
          <div className="space-y-3">
            <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
              Discovery Mode
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                onClick={() => setScanType('quick')}
                className={`p-3 rounded-md border text-xs cursor-pointer flex items-start gap-2.5 transition-colors ${
                  scanType === 'quick'
                    ? 'bg-neutral-100/90 dark:bg-neutral-800 border-neutral-400 dark:border-neutral-600 ring-1 ring-neutral-400 dark:ring-neutral-600'
                    : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                }`}
              >
                <input
                  type="radio"
                  name="scanType"
                  checked={scanType === 'quick'}
                  onChange={() => setScanType('quick')}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-neutral-900 dark:text-neutral-100">
                    Quick Discovery (Recommended)
                  </div>
                  <div className="text-neutral-500 text-[11px] mt-0.5 leading-relaxed">
                    ICMP sweep + ARP cache merge across target subnet (~320 ms probe timeout, TCP fallback on ICMP timeout, 64 concurrent workers, no added delay).
                  </div>
                </div>
              </label>

              <label
                onClick={() => setScanType('full')}
                className={`p-3 rounded-md border text-xs cursor-pointer flex items-start gap-2.5 transition-colors ${
                  scanType === 'full'
                    ? 'bg-neutral-100/90 dark:bg-neutral-800 border-neutral-400 dark:border-neutral-600 ring-1 ring-neutral-400 dark:ring-neutral-600'
                    : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                }`}
              >
                <input
                  type="radio"
                  name="scanType"
                  checked={scanType === 'full'}
                  onChange={() => setScanType('full')}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-neutral-900 dark:text-neutral-100">
                    Full Discovery &amp; Inspection
                  </div>
                  <div className="text-neutral-500 text-[11px] mt-0.5 leading-relaxed">
                    Deep fingerprinting with reverse DNS, per-interface mDNS/SSDP and NetBIOS on local subnets, bounded TCP port inspection (32 hosts, 8 ports/host), and TLS/HTTP/SSH banner grabbing.
                  </div>
                </div>
              </label>
            </div>
          </div>

          <div className="pt-2.5 border-t border-neutral-100 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-semibold text-neutral-800 dark:text-neutral-200">Target Subnet Scope</div>
              <div className="text-[11px] text-neutral-400">
                64 concurrent workers, no added delay across your active LAN or configured VLANs
              </div>
            </div>
            <select
              value={scanTarget}
              onChange={e => setScanTarget(e.target.value)}
              disabled={isScanning}
              className="bg-white dark:bg-neutral-800 text-xs border border-neutral-300 dark:border-neutral-700 rounded px-2.5 py-1.5 text-neutral-800 dark:text-neutral-200 font-mono"
            >
              <option value="active">Active Host Subnet ({networkInfo?.subnet || 'Auto'})</option>
              {subnets.length > 0 && (
                <option value="all">All Enabled Subnets ({subnets.filter(s => s.scanEnabled).length})</option>
              )}
              {subnets.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} — {s.cidr}{s.vlanId ? ` (VLAN ${s.vlanId})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Scanner State Display (Right Column) */}
        <div className="lg:col-span-5 flex flex-col">
          {isScanning ? (
            <div className="nw-surface border p-4 space-y-3 shadow-xs transition-colors flex-1 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <RotateCw className="w-5 h-5 text-emerald-500 animate-spin" />
              <div>
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  Scanning network...
                </h3>
                <p className="text-xs font-mono text-neutral-500">
                  Target: {scanTarget === 'active' ? (networkInfo?.subnet || 'Active subnet') : scanTarget} · 64 concurrent workers, no added delay
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-base font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
                {scanProgress.progress}%
              </span>
              <button
                onClick={handleCancelScan}
                disabled={isCancelling}
                className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>{isCancelling ? 'Cancelling...' : 'Cancel Scan'}</span>
              </button>
            </div>
          </div>

          {/* Progress bar */}
          <div className="w-full bg-neutral-200 dark:bg-neutral-700 h-2.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-500 h-full transition-all duration-150"
              style={{ width: `${scanProgress.progress}%` }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 text-xs">
            <div className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded">
              <span className="text-[10px] text-neutral-400 uppercase">Addresses Scanned</span>
              <div className="font-mono text-base font-semibold text-neutral-900 dark:text-neutral-100">
                {scanProgress.scanned} / {scanProgress.total}
              </div>
            </div>
            <div className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded">
              <span className="text-[10px] text-neutral-400 uppercase">Devices Discovered</span>
              <div className="font-mono text-base font-semibold text-emerald-600 dark:text-emerald-400">
                {scanProgress.found}
              </div>
            </div>
            <div className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded">
              <span className="text-[10px] text-neutral-400 uppercase">Worker Pool</span>
              <div className="font-mono text-base font-semibold text-neutral-600 dark:text-neutral-400">
                64 workers
              </div>
            </div>
          </div>
            </div>
          ) : lastScanResult ? (
            <div className="nw-surface border p-4 space-y-4 shadow-xs transition-colors flex-1 flex flex-col justify-between">
              <div className="flex items-center gap-3">
                {lastScanResult.cancelled ? (
                  <div className="w-9 h-9 rounded-full bg-amber-100 dark:bg-amber-950 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                ) : (
                  <div className="w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 truncate">
                    {lastScanResult.cancelled ? 'Scan cancelled (partial saved)' : 'Scan complete'}
                  </h3>
                  <p className="text-xs text-neutral-500 truncate">
                    {lastScanResult.cancelled ? 'Stopped' : 'Completed'} at {lastScanResult.timestamp} ({lastScanResult.durationMs}ms)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/70 rounded">
                  <div className="text-[10px] text-neutral-400 uppercase">Scanned</div>
                  <div className="text-base font-bold font-mono text-neutral-900 dark:text-neutral-100 tabular-nums">
                    {lastScanResult.scannedAddresses}
                    <span className="text-[10px] font-normal text-neutral-400 ml-1">/ {lastScanResult.totalAddresses}</span>
                  </div>
                </div>

                <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/70 rounded">
                  <div className="text-[10px] text-neutral-400 uppercase">Found</div>
                  <div className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {lastScanResult.devicesFound}
                  </div>
                </div>

                <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/70 rounded">
                  <div className="text-[10px] text-neutral-400 uppercase">New</div>
                  <div className="text-base font-bold font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                    {lastScanResult.newDevices}
                  </div>
                </div>

                <div className="p-2.5 bg-neutral-50 dark:bg-neutral-800/70 rounded">
                  <div className="text-[10px] text-neutral-400 uppercase">Target</div>
                  <div className="text-xs font-bold font-mono text-neutral-700 dark:text-neutral-300 truncate mt-1">
                    {lastScanResult.target || 'active'}
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => navigateTo('devices')}
                  className="px-3.5 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold rounded hover:bg-neutral-800 dark:hover:bg-white transition-colors flex items-center gap-1.5"
                >
                  <span>View Devices</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleStartScan}
                  className="px-3.5 py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-medium rounded hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors border border-neutral-300 dark:border-neutral-700 inline-flex items-center gap-1.5"
                >
                  <RotateCw className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Rescan</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="nw-surface border p-5 text-center space-y-3 shadow-xs transition-colors flex-1 flex flex-col items-center justify-center">
              <div className="w-10 h-10 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-500">
                <Radio className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  Ready to scan
                </h3>
                <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
                  Subnet <span className="font-mono text-neutral-700 dark:text-neutral-300">{networkInfo?.subnet || 'Detecting...'}</span> targets {Math.min(254, networkInfo?.totalAddresses || 254)} host addresses.
                </p>
              </div>
              <button
                onClick={handleStartScan}
                className="px-4 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold rounded hover:bg-neutral-800 dark:hover:bg-white transition-colors inline-flex items-center gap-2"
              >
                <Radar className="w-4 h-4 text-emerald-500" />
                <span>Start Quick Discovery</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* In-app Scanner Architecture & Methodology Documentation */}
      <div className="nw-surface border overflow-hidden shadow-xs">
        <button
          type="button"
          onClick={() => setShowDocs(v => !v)}
          className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
        >
          <span className="flex items-center gap-2">
            <Info className="w-4 h-4 text-emerald-500" />
            <span>Scanner Steps &amp; Protocol Behavior</span>
          </span>
          {showDocs ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
        </button>

        {showDocs && (
          <div className="px-4 pb-4 pt-3 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
            <p>
              <strong className="text-neutral-900 dark:text-neutral-100">1. Target Resolution &amp; Scoping:</strong> Interfaces with prefix longer than /24 (e.g. /25-/32) except /32 host routes scan their exact CIDR, while shorter-prefix interfaces (e.g. /16 or /20) scope automatically to the host&apos;s local /24 slice. Offline detection applies strictly to IPs inside the scanned slice, keeping hosts outside that slice untouched.
            </p>
            <p>
              <strong className="text-neutral-900 dark:text-neutral-100">2. Worker Pool &amp; TCP Fallback:</strong> A pool of 64 concurrent workers (no added delay) immediately pulls the next IP as each probe completes. Every target receives an OS ICMP echo probe (~320 ms on Quick, ~500 ms on Full); whenever ICMP times out or lacks permissions, an automatic TCP knock on ports 80, 443, 445, and 22 treats both TCP connect and ECONNREFUSED/RST as alive.
            </p>
            <p>
              <strong className="text-neutral-900 dark:text-neutral-100">3. Local ARP &amp; Multicast vs. Routed Subnets:</strong> ARP cache merge and explicit per-interface mDNS/SSDP multicast attribution apply only to directly attached L2 subnets. Routed VLANs rely on ICMP/TCP reachability and match device identities strictly by IP + subnet ID so hosts behind a router never merge on a shared gateway MAC.
            </p>
            <p>
              <strong className="text-neutral-900 dark:text-neutral-100">4. Banners, Bounded Enrichment, Scheduling &amp; Cancellation:</strong> Host enrichment runs up to 32 hosts at once with 8 concurrent port sockets per host, performing passive TLS/HTTP/SSH/RTSP banner grabbing on Full Discovery. Optional host Nmap XML (-oX) acceleration can be enabled in Settings when installed, falling back automatically to the 64-worker Node.js engine. Scheduled ticks skip if any scan is active (logging to Events), SSE disconnects reconnect without halting the scan, and cancelling saves partial hits without marking devices offline.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

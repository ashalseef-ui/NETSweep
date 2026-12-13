import React, { useMemo, useState } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { useNetwork } from '../../context/NetworkContext';
import { Device } from '../../types/device';
import {
  Activity,
  ArrowRight,
  Gauge,
  Grid,
  Layers,
  Radar,
  Shield,
  Sparkles,
  Waypoints,
  Zap,
} from 'lucide-react';

interface BreathingDialProps {
  id: string;
  label: string;
  percent: number;
  centerValue: string;
  centerSub: string;
  gradientFrom: string;
  gradientTo: string;
  auraColor: string;
  secondaryPercent?: number;
  secondaryColor?: string;
  footer?: React.ReactNode;
  onAction?: () => void;
}

const BreathingDial: React.FC<BreathingDialProps> = ({
  id,
  label,
  percent,
  centerValue,
  centerSub,
  gradientFrom,
  gradientTo,
  auraColor,
  secondaryPercent,
  secondaryColor = '#06b6d4',
  footer,
  onAction,
}) => {
  const clamped = Math.min(100, Math.max(0, percent));
  const r = 44;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (clamped / 100) * c;

  const innerR = 34;
  const innerC = 2 * Math.PI * innerR;
  const innerOffset =
    secondaryPercent !== undefined
      ? innerC - (Math.min(100, Math.max(0, secondaryPercent)) / 100) * innerC
      : 0;

  return (
    <div className="relative overflow-hidden rounded-[var(--nw-radius)] border border-indigo-200/70 bg-white/95 p-3.5 shadow-xs transition-all hover:shadow-md flex flex-col justify-between gap-2.5">
      {/* Top gradient hairline */}
      <div
        className="absolute inset-x-0 top-0 h-1"
        style={{ background: `linear-gradient(90deg, ${gradientFrom}, ${gradientTo})` }}
      />

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
          {label}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold text-slate-500">
          <span
            className="w-2 h-2 rounded-full nw-gauge-breathe"
            style={{ backgroundColor: gradientFrom }}
          />
          LIVE
        </span>
      </div>

      <button
        type="button"
        onClick={onAction}
        className={`relative mx-auto flex items-center justify-center w-32 h-32 ${
          onAction ? 'cursor-pointer group' : 'cursor-default'
        }`}
        title={onAction ? `Inspect ${label}` : undefined}
      >
        {/* Breathing soft ambient aura */}
        <span
          className="nw-aura-breathe absolute inset-3 rounded-full pointer-events-none"
          style={{
            background: `radial-gradient(circle, ${auraColor} 0%, transparent 72%)`,
          }}
          aria-hidden="true"
        />

        <svg viewBox="0 0 112 112" className="w-32 h-32 -rotate-90 select-none">
          <defs>
            <linearGradient id={`grad-${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={gradientFrom} />
              <stop offset="100%" stopColor={gradientTo} />
            </linearGradient>
          </defs>

          {/* Subtle breathing outer tick ring */}
          <circle
            cx="56"
            cy="56"
            r="51"
            fill="none"
            stroke="rgba(99, 102, 241, 0.16)"
            strokeWidth="1.5"
            strokeDasharray="2 5"
            className="nw-gauge-breathe"
          />

          {/* Base Track */}
          <circle
            cx="56"
            cy="56"
            r={r}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="8"
          />

          {/* Active Progress Arc */}
          <circle
            cx="56"
            cy="56"
            r={r}
            fill="none"
            stroke={`url(#grad-${id})`}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={dashOffset}
            className="transition-all duration-700 ease-out"
          />

          {/* Optional Inner Concentric Ring */}
          {secondaryPercent !== undefined && (
            <>
              <circle
                cx="56"
                cy="56"
                r={innerR}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth="4.5"
              />
              <circle
                cx="56"
                cy="56"
                r={innerR}
                fill="none"
                stroke={secondaryColor}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={innerC}
                strokeDashoffset={innerOffset}
                className="transition-all duration-700 ease-out"
              />
            </>
          )}
        </svg>

        {/* Center Readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900 tracking-tight group-hover:scale-105 transition-transform">
            {centerValue}
          </span>
          <span className="text-[10px] font-semibold text-slate-500 mt-0.5 max-w-[74px] truncate">
            {centerSub}
          </span>
        </div>
      </button>

      {footer && <div className="pt-1 border-t border-slate-100">{footer}</div>}
    </div>
  );
};

export const ThemeAdaptiveWidget: React.FC = () => {
  const { themeId } = useTheme();
  const {
    devices,
    subnets,
    networkInfo,
    isScanning,
    scanProgress,
    startScan,
    selectDevice,
    navigateTo,
  } = useNetwork();
  const [hoveredDevice, setHoveredDevice] = useState<Device | null>(null);
  const [reachMode, setReachMode] = useState<'online' | 'trusted'>('online');
  const [latencyMode, setLatencyMode] = useState<'current' | 'avg' | 'peak'>('current');
  const [spectrumFilter, setSpectrumFilter] = useState<'all' | 'online' | 'fast' | 'unverified'>('all');

  const octetMap = useMemo(() => {
    const map = new Map<number, Device>();
    for (const dev of devices) {
      const parts = dev.ip.split('.');
      const last = Number(parts[3]);
      if (!Number.isNaN(last)) {
        const existing = map.get(last);
        if (!existing || (dev.status === 'online' && existing.status !== 'online')) {
          map.set(last, dev);
        }
      }
    }
    return map;
  }, [devices]);

  const matrixOctets = useMemo(() => {
    const base = Array.from({ length: 48 }, (_, i) => i + 1);
    const extra = Array.from(octetMap.keys())
      .filter(o => o > 48)
      .sort((a, b) => a - b)
      .slice(0, 16);
    return [...base, ...extra];
  }, [octetMap]);

  if (themeId === 'studio-obsidian') {
    return null;
  }

  // 5. Prism Pulse: Bright Chromatic Daylight & Breathing Telemetry Gauges
  if (themeId === 'prism-pulse') {
    const totalCount = devices.length;
    const onlineDevices = devices.filter(d => d.status === 'online');
    const onlineCount = onlineDevices.length;
    const knownCount = devices.filter(d => d.trustStatus === 'known').length;
    const unverifiedCount = devices.filter(d => !d.trustStatus || d.trustStatus === 'unknown' || d.isNew).length;
    const fastCount = onlineDevices.filter(d => typeof d.latencyMs === 'number' && d.latencyMs < 5).length;

    const onlinePct = totalCount > 0 ? Math.round((onlineCount / totalCount) * 100) : 0;
    const knownPct = totalCount > 0 ? Math.round((knownCount / totalCount) * 100) : 0;
    const reachPct = reachMode === 'online' ? onlinePct : knownPct;

    const deviceLatencies = onlineDevices
      .map(d => d.latencyMs)
      .filter((v): v is number => typeof v === 'number' && v >= 0);
    const avgDeviceLatency =
      deviceLatencies.length > 0
        ? Math.round((deviceLatencies.reduce((a, b) => a + b, 0) / deviceLatencies.length) * 10) / 10
        : 0;
    const peakDeviceLatency = deviceLatencies.length > 0 ? Math.max(...deviceLatencies) : 0;

    const ping = networkInfo?.pingStats;
    const rawLatencyMs =
      latencyMode === 'current'
        ? ping?.currentMs || avgDeviceLatency
        : latencyMode === 'avg'
        ? ping?.avgMs || avgDeviceLatency
        : ping?.peakMs || peakDeviceLatency;
    const latencyDisplay = rawLatencyMs > 0 ? `${Math.round(rawLatencyMs * 10) / 10}ms` : '—';
    const latencyScalePct =
      rawLatencyMs > 0 ? Math.min(100, Math.max(12, Math.round((rawLatencyMs / 40) * 100))) : 18;
    const latencyQuality =
      rawLatencyMs === 0
        ? 'Idle Probe'
        : rawLatencyMs < 10
        ? 'Ultra Crisp LAN'
        : rawLatencyMs < 30
        ? 'Healthy Link'
        : 'Elevated RTT';

    const primarySubnet = subnets[0];
    const subnetCapacity = Math.max(1, primarySubnet?.totalHosts || networkInfo?.totalAddresses || 254);
    const subnetUsed = primarySubnet?.deviceCount ?? totalCount;
    const subnetPct = Math.min(100, Math.max(totalCount > 0 ? 4 : 0, Math.round((subnetUsed / subnetCapacity) * 100)));

    const pingHistory = ping?.history && ping.history.length > 0 ? ping.history.slice(-14) : deviceLatencies.slice(0, 14);
    const maxHist = Math.max(1, ...pingHistory);

    const spectrumDevices = devices
      .filter(dev => {
        if (spectrumFilter === 'online') return dev.status === 'online';
        if (spectrumFilter === 'fast') return dev.status === 'online' && typeof dev.latencyMs === 'number' && dev.latencyMs < 5;
        if (spectrumFilter === 'unverified') return !dev.trustStatus || dev.trustStatus === 'unknown' || dev.isNew;
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'online' && b.status !== 'online') return -1;
        if (a.status !== 'online' && b.status === 'online') return 1;
        return (a.latencyMs ?? 999) - (b.latencyMs ?? 999);
      })
      .slice(0, 8);

    return (
      <section className="nw-surface border p-4 space-y-4">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-indigo-100">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[var(--nw-radius)] bg-gradient-to-br from-violet-600 via-cyan-500 to-rose-500 text-white flex items-center justify-center shadow-xs shrink-0">
              <Gauge className="w-4 h-4 nw-gauge-breathe" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold tracking-tight text-slate-900 font-[family-name:var(--font-display)]">
                  Prism Pulse — Live Telemetry Gauges
                </h3>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">
                  {networkInfo?.subnet || 'LAN Active'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Interactive breathing dials wired to live discovery &amp; RTT telemetry. Click any dial or host tile to drill in.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isScanning}
              onClick={() => startScan('quick')}
              className="px-3 py-1.5 text-xs font-semibold text-white rounded-[var(--nw-radius)] bg-gradient-to-r from-violet-600 to-cyan-500 hover:opacity-95 disabled:opacity-60 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
            >
              <Radar className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              <span>{isScanning ? `Sweeping ${scanProgress.progress}%` : 'Quick Pulse Sweep'}</span>
            </button>
          </div>
        </div>

        {/* 3 Interactive Breathing Radial Gauges */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* Gauge 1: Reachability & Known Ratio */}
          <BreathingDial
            id="reachability"
            label={reachMode === 'online' ? 'Host Reachability' : 'Trusted Identity'}
            percent={reachPct}
            centerValue={`${reachPct}%`}
            centerSub={
              reachMode === 'online'
                ? `${onlineCount} / ${totalCount} online`
                : `${knownCount} / ${totalCount} known`
            }
            gradientFrom="#10b981"
            gradientTo="#06b6d4"
            auraColor="rgba(6, 182, 212, 0.34)"
            onAction={() => navigateTo('devices')}
            footer={
              <div className="flex items-center justify-between gap-1.5">
                <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setReachMode('online')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      reachMode === 'online'
                        ? 'bg-white text-emerald-700 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Online ({onlineCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setReachMode('trusted')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      reachMode === 'trusted'
                        ? 'bg-white text-cyan-700 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Known ({knownCount})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('devices')}
                  className="text-[11px] font-semibold text-cyan-700 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
                >
                  <span>Hosts</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            }
          />

          {/* Gauge 2: Latency & Live RTT Sparkline */}
          <BreathingDial
            id="latency"
            label="Gateway & Link RTT"
            percent={latencyScalePct}
            centerValue={latencyDisplay}
            centerSub={latencyQuality}
            gradientFrom="#7c3aed"
            gradientTo="#f43f5e"
            auraColor="rgba(124, 58, 237, 0.32)"
            onAction={() => setLatencyMode(prev => (prev === 'current' ? 'avg' : prev === 'avg' ? 'peak' : 'current'))}
            footer={
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-[10px] font-semibold">
                    {(['current', 'avg', 'peak'] as const).map(mode => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setLatencyMode(mode)}
                        className={`px-2 py-0.5 rounded capitalize transition-colors ${
                          latencyMode === mode
                            ? 'bg-white text-violet-700 shadow-2xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {mode === 'current' ? 'Now' : mode}
                      </button>
                    ))}
                  </div>
                  <span className="text-[10px] font-mono text-slate-500">
                    Loss {ping?.packetLossPercent ?? 0}%
                  </span>
                </div>
                {pingHistory.length > 0 && (
                  <div className="flex items-end gap-0.5 h-4 px-0.5" title="Recent RTT samples">
                    {pingHistory.map((val, idx) => (
                      <span
                        key={idx}
                        className="flex-1 rounded-t-xs bg-gradient-to-t from-violet-500 to-rose-400 transition-all"
                        style={{ height: `${Math.max(20, Math.round((val / maxHist) * 100))}%` }}
                      />
                    ))}
                  </div>
                )}
              </div>
            }
          />

          {/* Gauge 3: Subnet Saturation & Trust Harmony */}
          <BreathingDial
            id="saturation"
            label="IPAM & Trust Ring"
            percent={subnetPct}
            secondaryPercent={knownPct}
            secondaryColor="#10b981"
            centerValue={`${subnetPct}%`}
            centerSub={`${subnetUsed}/${subnetCapacity} IPs`}
            gradientFrom="#f59e0b"
            gradientTo="#ec4899"
            auraColor="rgba(245, 158, 11, 0.30)"
            onAction={() => navigateTo('subnets')}
            footer={
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <div className="flex items-center gap-2 text-slate-600 font-medium">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    Subnet {subnetPct}%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Trust {knownPct}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('subnets')}
                  className="text-[11px] font-semibold text-rose-600 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
                >
                  <span>IPAM</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            }
          />
        </div>

        {/* Chromatic Host Spectrum Deck */}
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-violet-600" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Chromatic Host Spectrum
              </span>
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'all', label: `All (${totalCount})`, activeClass: 'bg-violet-600 text-white' },
                  { id: 'online', label: `Online (${onlineCount})`, activeClass: 'bg-emerald-600 text-white' },
                  { id: 'fast', label: `Fast <5ms (${fastCount})`, activeClass: 'bg-cyan-600 text-white' },
                  { id: 'unverified', label: `Review (${unverifiedCount})`, activeClass: 'bg-rose-500 text-white' },
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSpectrumFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-[var(--nw-radius)] transition-colors whitespace-nowrap shrink-0 ${
                    spectrumFilter === tab.id
                      ? tab.activeClass
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {spectrumDevices.length === 0 ? (
            <div className="rounded-[var(--nw-radius)] border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
              No hosts match this spectrum filter. Run a pulse sweep or switch filter tabs.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {spectrumDevices.map(dev => {
                const isOnline = dev.status === 'online';
                const isWarning = !dev.trustStatus || dev.trustStatus === 'unknown' || dev.isNew;
                const barGradient = !isOnline
                  ? 'from-slate-400 to-slate-500'
                  : isWarning
                  ? 'from-amber-500 to-rose-500'
                  : 'from-emerald-500 to-cyan-500';
                const rtt = dev.latencyMs ?? 0;
                const rttFill = isOnline
                  ? Math.min(100, Math.max(15, Math.round((1 - Math.min(rtt, 40) / 45) * 100)))
                  : 8;

                return (
                  <button
                    key={dev.id}
                    type="button"
                    onClick={() => selectDevice(dev.id)}
                    onMouseEnter={() => setHoveredDevice(dev)}
                    className="text-left rounded-[var(--nw-radius)] border border-indigo-100 bg-white p-3 hover:border-violet-400 hover:shadow-md transition-all group space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isOnline
                              ? isWarning
                                ? 'bg-rose-500 nw-gauge-breathe'
                                : 'bg-emerald-500 nw-gauge-breathe'
                              : 'bg-slate-300'
                          }`}
                        />
                        <span className="text-xs font-bold text-slate-900 truncate group-hover:text-violet-700">
                          {dev.customAlias || dev.name}
                        </span>
                      </span>
                      <span className="text-[10px] font-mono font-semibold text-slate-500 shrink-0 tabular-nums">
                        {dev.isLocalHost ? 'LOCAL' : dev.latencyMs != null ? `${dev.latencyMs}ms` : 'OFF'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                      <span className="truncate">{dev.ip}</span>
                      <span className="text-[10px] text-violet-600 font-semibold shrink-0">
                        {dev.services?.length ? `${dev.services.length} svc` : dev.type}
                      </span>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${barGradient}`}
                        style={{ width: `${rttFill}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {hoveredDevice && (
            <div className="rounded-[var(--nw-radius)] bg-gradient-to-r from-violet-50 via-cyan-50 to-rose-50 border border-violet-200/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <Zap className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                <span className="font-semibold text-slate-900 truncate">
                  {hoveredDevice.customAlias || hoveredDevice.name}
                </span>
                <span className="font-mono text-violet-700">{hoveredDevice.ip}</span>
                <span className="text-slate-500 hidden sm:inline truncate">
                  {hoveredDevice.vendor || 'Unknown Vendor'} · {hoveredDevice.mac}
                </span>
              </div>
              <button
                type="button"
                onClick={() => selectDevice(hoveredDevice.id)}
                className="text-xs font-semibold text-violet-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Activity className="w-3 h-3" />
                <span>Inspect Host</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  // 1. Tactical NOC: Interactive IPv4 Host Matrix Heatmap
  if (themeId === 'tactical-amber') {
    const inspected = hoveredDevice || devices.find(d => d.status === 'online') || devices[0] || null;
    const onlineCount = devices.filter(d => d.status === 'online').length;

    return (
      <section className="nw-surface border p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-neutral-200/70 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Grid className="w-4 h-4 nw-accent-text shrink-0" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-neutral-100 font-[family-name:var(--font-display)]">
              IPv4 Host Matrix — {networkInfo?.subnet || 'Local Subnet'}
            </h3>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-[1px] bg-amber-500" />
              <span>Active ({onlineCount})</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-[1px] bg-sky-400" />
              <span>Local / Gateway</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-[1px] bg-neutral-500/50" />
              <span>Offline</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-8 sm:grid-cols-12 md:grid-cols-16 gap-1">
          {matrixOctets.map(oct => {
            const dev = octetMap.get(oct);
            const isOnline = dev?.status === 'online';
            const isCore = Boolean(dev?.isLocalHost || (dev?.ip && dev.ip === networkInfo?.gateway));

            return (
              <button
                key={oct}
                type="button"
                disabled={!dev}
                onMouseEnter={() => dev && setHoveredDevice(dev)}
                onFocus={() => dev && setHoveredDevice(dev)}
                onClick={() => dev && selectDevice(dev.id)}
                className={`h-7 border text-[10px] font-mono tabular-nums flex items-center justify-center transition-all rounded-[2px] ${
                  dev
                    ? isCore
                      ? 'bg-sky-500/20 border-sky-400/70 text-sky-300 hover:bg-sky-500/35 cursor-pointer font-semibold'
                      : isOnline
                      ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 hover:bg-amber-500/35 cursor-pointer font-semibold'
                      : 'bg-neutral-800/80 border-neutral-700 text-neutral-400 hover:border-neutral-500 cursor-pointer'
                    : 'bg-neutral-900/40 border-neutral-800/70 text-neutral-600 cursor-default'
                }`}
                title={
                  dev
                    ? `${dev.customAlias || dev.name} (${dev.ip}) · ${dev.status}`
                    : `.${oct} unassigned`
                }
              >
                .{oct}
              </button>
            );
          })}
        </div>

        {inspected && (
          <div className="pt-2 border-t border-neutral-200/60 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-mono font-semibold text-amber-400">{inspected.ip}</span>
              <span className="font-medium text-neutral-900 dark:text-neutral-100 truncate">
                {inspected.customAlias || inspected.name}
              </span>
              <span className="text-neutral-500 dark:text-neutral-400 hidden sm:inline truncate">
                {inspected.vendor || 'Unknown Vendor'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => selectDevice(inspected.id)}
              className="text-xs font-medium nw-accent-text hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Inspect host</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </section>
    );
  }

  // 2. Nordic Daylight: Subnet Capacity & Trust Posture Overview
  if (themeId === 'nordic-daylight') {
    const knownCount = devices.filter(d => d.trustStatus === 'known').length;
    const guestCount = devices.filter(d => d.trustStatus === 'guest').length;
    const unknownCount = Math.max(0, devices.length - knownCount - guestCount);
    const total = Math.max(1, devices.length);

    return (
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Subnet Capacity */}
        <div className="nw-surface border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 nw-accent-text" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-200">
                Subnet Utilization
              </h3>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('subnets')}
              className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white inline-flex items-center gap-1"
            >
              <span>IPAM</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {subnets.length === 0 ? (
            <p className="text-xs text-neutral-400 py-2">No subnet definitions tracked yet.</p>
          ) : (
            <div className="space-y-2.5">
              {subnets.slice(0, 3).map(sub => {
                const used = sub.deviceCount ?? devices.length;
                const online = sub.onlineCount ?? devices.filter(d => d.status === 'online').length;
                const pct = Math.min(100, Math.max(4, Math.round((used / Math.max(1, sub.totalHosts || 254)) * 100)));
                return (
                  <div key={sub.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate">
                        {sub.name} <span className="font-mono text-neutral-500">({sub.cidr})</span>
                      </span>
                      <span className="font-mono text-[11px] text-neutral-500 tabular-nums shrink-0">
                        {online} online / {used} seen
                      </span>
                    </div>
                    <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                      <div
                        className="h-full nw-accent-bg transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Device Trust Breakdown */}
        <div className="nw-surface border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 nw-accent-text" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-200">
                Endpoint Trust Posture
              </h3>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('devices')}
              className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white inline-flex items-center gap-1"
            >
              <span>Review</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="h-3 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden flex">
            <div
              className="h-full bg-emerald-600 transition-all"
              style={{ width: `${(knownCount / total) * 100}%` }}
              title={`Known: ${knownCount}`}
            />
            <div
              className="h-full bg-blue-600 transition-all"
              style={{ width: `${(guestCount / total) * 100}%` }}
              title={`Guest: ${guestCount}`}
            />
            <div
              className="h-full bg-amber-500 transition-all"
              style={{ width: `${(unknownCount / total) * 100}%` }}
              title={`Unknown: ${unknownCount}`}
            />
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1 text-xs">
            <div className="p-2 rounded-[var(--nw-radius)] bg-neutral-50 dark:bg-neutral-800/60">
              <div className="text-[10px] uppercase text-neutral-500 font-semibold">Known</div>
              <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                {knownCount}
              </div>
            </div>
            <div className="p-2 rounded-[var(--nw-radius)] bg-neutral-50 dark:bg-neutral-800/60">
              <div className="text-[10px] uppercase text-neutral-500 font-semibold">Guest</div>
              <div className="font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
                {guestCount}
              </div>
            </div>
            <div className="p-2 rounded-[var(--nw-radius)] bg-neutral-50 dark:bg-neutral-800/60">
              <div className="text-[10px] uppercase text-neutral-500 font-semibold">Unverified</div>
              <div className="font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
                {unknownCount}
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // 3. Spatial Midnight: Interactive Radial LAN Constellation
  const constellationHosts = [
    ...devices.filter(d => d.status === 'online'),
    ...devices.filter(d => d.status !== 'online'),
  ].slice(0, 8);

  const cx = 220;
  const cy = 110;
  const rx = 148;
  const ry = 76;

  return (
    <section className="nw-surface border p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Waypoints className="w-4 h-4 nw-accent-text" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-neutral-100 font-[family-name:var(--font-display)]">
            Radial LAN Constellation
          </h3>
        </div>
        <button
          type="button"
          onClick={() => navigateTo('network')}
          className="text-xs font-medium nw-accent-text hover:underline inline-flex items-center gap-1"
        >
          <span>Full Topology</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
        <div className="lg:col-span-2 bg-neutral-950/50 border border-indigo-400/20 rounded-[var(--nw-radius)] p-2">
          <svg viewBox="0 0 440 220" className="w-full h-48 select-none">
            <ellipse
              cx={cx}
              cy={cy}
              rx={rx}
              ry={ry}
              fill="none"
              stroke="rgba(129, 140, 248, 0.2)"
              strokeDasharray="4 4"
            />
            {constellationHosts.map((host, idx) => {
              const angle = (idx / Math.max(1, constellationHosts.length)) * Math.PI * 2 - Math.PI / 2;
              const nx = cx + Math.cos(angle) * rx;
              const ny = cy + Math.sin(angle) * ry;
              const isOnline = host.status === 'online';
              return (
                <g
                  key={host.id}
                  onClick={() => selectDevice(host.id)}
                  onMouseEnter={() => setHoveredDevice(host)}
                  className="cursor-pointer group"
                >
                  <line
                    x1={cx}
                    y1={cy}
                    x2={nx}
                    y2={ny}
                    stroke={isOnline ? 'var(--nw-accent)' : 'rgba(148,163,184,0.35)'}
                    strokeOpacity={isOnline ? 0.55 : 0.3}
                    strokeWidth={isOnline ? 1.5 : 1}
                  />
                  <circle
                    cx={nx}
                    cy={ny}
                    r={isOnline ? 7 : 5}
                    fill={isOnline ? '#0d1633' : '#18181b'}
                    stroke={isOnline ? 'var(--nw-accent)' : '#64748b'}
                    strokeWidth={2}
                  />
                  <text
                    x={nx}
                    y={ny + (ny >= cy ? 17 : -12)}
                    textAnchor="middle"
                    fill="#cbd5e1"
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {host.ip.split('.').slice(-2).join('.')}
                  </text>
                </g>
              );
            })}

            {/* Core Gateway / Host Node */}
            <g>
              <circle
                cx={cx}
                cy={cy}
                r={16}
                fill="rgba(20, 241, 217, 0.14)"
                stroke="var(--nw-accent)"
                strokeWidth={2}
              />
              <text
                x={cx}
                y={cy + 3}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize="8.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                GW
              </text>
            </g>
          </svg>
        </div>

        <div className="space-y-2 text-xs">
          <div className="p-3 rounded-[var(--nw-radius)] bg-neutral-950/50 border border-indigo-400/20 space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-neutral-400">Gateway Core</div>
            <div className="font-mono font-semibold text-neutral-100">
              {networkInfo?.gateway || '—'}
            </div>
            <div className="text-[11px] text-neutral-400">
              Local: <span className="font-mono text-neutral-200">{networkInfo?.localIp || '—'}</span>
            </div>
          </div>

          {hoveredDevice ? (
            <div className="p-3 rounded-[var(--nw-radius)] bg-neutral-950/50 border border-indigo-400/20 space-y-1">
              <div className="text-[10px] uppercase tracking-wider nw-accent-text">Focused Node</div>
              <div className="font-semibold text-neutral-100 truncate">
                {hoveredDevice.customAlias || hoveredDevice.name}
              </div>
              <div className="font-mono text-[11px] text-neutral-400">
                {hoveredDevice.ip} ·{' '}
                {hoveredDevice.isLocalHost
                  ? 'local'
                  : hoveredDevice.latencyMs != null
                  ? `${hoveredDevice.latencyMs} ms`
                  : '—'}
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-[var(--nw-radius)] bg-neutral-950/50 border border-indigo-400/20 text-neutral-400 text-[11px]">
              Hover or click any constellation node to inspect services, banners, and switch-port attachment.
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

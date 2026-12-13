import React from 'react';
import { useNetwork, AppPage } from '../../context/NetworkContext';
import { useTheme } from '../../context/ThemeContext';
import { THEME_CATALOG } from '../../themes/themeCatalog';
import {
  LayoutDashboard,
  HardDrive,
  Network,
  Radar,
  Clock,
  Settings,
  ShieldCheck,
  Wifi,
  Github,
  X,
  Layers,
  Waypoints,
  Briefcase,
  Palette
} from 'lucide-react';

interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  compactRail?: boolean;
  hideDesktop?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  mobileOpen = false,
  onMobileClose,
  compactRail = false,
  hideDesktop = false,
}) => {
  const {
    activePage,
    navigateTo,
    devices,
    events,
    subnets,
    neighbors,
    assetSummary,
    networkInfo
  } = useNetwork();
  const { activeTheme } = useTheme();

  const onlineDevicesCount = devices.filter(d => d.status === 'online').length;
  const newDevicesCount = devices.filter(d => d.isNew).length;

  const handleNav = (page: AppPage) => {
    navigateTo(page);
    if (onMobileClose) {
      onMobileClose();
    }
  };

  const navItemClass = (page: AppPage, isCompact: boolean) => {
    const isActive = activePage === page;
    if (isCompact) {
      return `relative w-full flex items-center justify-center p-2.5 transition-colors rounded-[var(--nw-radius)] ${
        isActive
          ? 'bg-neutral-200/80 dark:bg-neutral-800/90 text-neutral-900 dark:text-neutral-50'
          : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60 hover:text-neutral-900 dark:hover:text-neutral-100'
      }`;
    }
    return `w-full flex items-center justify-between px-3 py-2 text-xs font-medium transition-colors rounded-[var(--nw-radius)] ${
      isActive
        ? 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 font-semibold'
        : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-200'
    }`;
  };

  const renderCompactRail = () => {
    const items: Array<{ page: AppPage; label: string; icon: React.ReactNode; dot?: boolean }> = [
      { page: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { page: 'devices', label: `Devices (${onlineDevicesCount}/${devices.length})`, icon: <HardDrive className="w-4 h-4" />, dot: newDevicesCount > 0 },
      { page: 'network', label: 'Network Topology', icon: <Network className="w-4 h-4" /> },
      { page: 'subnets', label: `Subnets (${subnets.length})`, icon: <Layers className="w-4 h-4" /> },
      { page: 'neighbors', label: `Neighbors & Switches (${neighbors?.neighbors.length ?? 0})`, icon: <Waypoints className="w-4 h-4" />, dot: (neighbors?.conflicts.length ?? 0) > 0 },
      { page: 'assets', label: `Assets (${assetSummary?.taggedAssets ?? 0})`, icon: <Briefcase className="w-4 h-4" /> },
      { page: 'scanner', label: 'Scanner', icon: <Radar className="w-4 h-4" /> },
      { page: 'events', label: `Events (${events.length})`, icon: <Clock className="w-4 h-4" /> },
      { page: 'themes', label: 'Themes Studio', icon: <Palette className="w-4 h-4" /> },
      { page: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
    ];

    return (
      <div className="flex flex-col items-center justify-between h-full py-3 px-2">
        <div className="w-full space-y-3 flex flex-col items-center">
          <button
            onClick={() => handleNav('dashboard')}
            className="p-1.5 rounded-[var(--nw-radius)] hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60 transition-colors"
            title={`NETWATCH — ${activeTheme.name}`}
          >
            <img src="/favicon.svg" alt="NETWATCH" className="w-6 h-6 rounded shadow-xs" />
          </button>

          <nav className="w-full space-y-1">
            {items.map(item => {
              const isActive = activePage === item.page;
              return (
                <button
                  key={item.page}
                  onClick={() => handleNav(item.page)}
                  className={navItemClass(item.page, true)}
                  style={isActive ? { color: 'var(--nw-accent)' } : undefined}
                  title={item.label}
                  aria-label={item.label}
                >
                  {item.icon}
                  {item.dot && (
                    <span
                      className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-500"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-2 pt-2 border-t border-neutral-200/80 dark:border-neutral-800 w-full">
          <div
            className="p-1.5 text-neutral-500 dark:text-neutral-400"
            title={`${networkInfo?.interfaceName || 'Interface'} · ${networkInfo?.localIp || '—'}`}
          >
            <Wifi className="w-3.5 h-3.5 nw-accent-text" />
          </div>
        </div>
      </div>
    );
  };

  const renderContent = (isMobile = false) => (
    <>
      {/* Top Header & Navigation */}
      <div className="p-3 overflow-y-auto">
        <div className="flex items-center justify-between px-2 py-2 mb-4">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="NETWATCH" className="w-6 h-6 rounded shadow-xs shrink-0" />
            <div>
              <div className="text-sm font-bold tracking-tight text-neutral-900 dark:text-neutral-100 leading-none font-[family-name:var(--font-display)]">
                NETWATCH
              </div>
              <div className="text-[10px] text-neutral-500 dark:text-neutral-400 leading-none mt-1">
                {activeTheme.name}
              </div>
            </div>
          </div>
          {isMobile && onMobileClose && (
            <button
              onClick={onMobileClose}
              className="p-1 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-800 transition-colors"
              title="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation Categories */}
        <nav className="space-y-4">
          <div>
            <div className="px-2 text-[10px] font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider mb-1">
              Overview
            </div>
            <button
              onClick={() => handleNav('dashboard')}
              className={navItemClass('dashboard', false)}
              style={activePage === 'dashboard' ? { color: 'var(--nw-accent)' } : undefined}
            >
              <div className="flex items-center gap-2.5">
                <LayoutDashboard className="w-4 h-4" />
                <span>Dashboard</span>
              </div>
            </button>
          </div>

          <div>
            <div className="px-2 text-[10px] font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider mb-1">
              Network
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => handleNav('devices')}
                className={navItemClass('devices', false)}
                style={activePage === 'devices' ? { color: 'var(--nw-accent)' } : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <HardDrive className="w-4 h-4" />
                  <span>Devices</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-[11px] tabular-nums">
                  <span className="text-neutral-700 dark:text-neutral-300 font-semibold">
                    {onlineDevicesCount}
                  </span>
                  <span className="text-neutral-400 dark:text-neutral-500">
                    /{devices.length}
                  </span>
                  {newDevicesCount > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 ml-0.5" title="New device discovered" />
                  )}
                </div>
              </button>

              <button
                onClick={() => handleNav('network')}
                className={navItemClass('network', false)}
                style={activePage === 'network' ? { color: 'var(--nw-accent)' } : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <Network className="w-4 h-4" />
                  <span>Network</span>
                </div>
              </button>

              <button
                onClick={() => handleNav('subnets')}
                className={navItemClass('subnets', false)}
                style={activePage === 'subnets' ? { color: 'var(--nw-accent)' } : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4" />
                  <span>Subnets</span>
                </div>
                <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                  {subnets.length}
                </span>
              </button>

              <button
                onClick={() => handleNav('neighbors')}
                className={navItemClass('neighbors', false)}
                style={activePage === 'neighbors' ? { color: 'var(--nw-accent)' } : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <Waypoints className="w-4 h-4" />
                  <span>Neighbors</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-[11px] tabular-nums">
                  <span className="text-neutral-500 dark:text-neutral-400">
                    {neighbors?.neighbors.length ?? 0}
                  </span>
                  {(neighbors?.conflicts.length ?? 0) > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" title="Neighbor conflict detected" />
                  )}
                </div>
              </button>

              <button
                onClick={() => handleNav('assets')}
                className={navItemClass('assets', false)}
                style={activePage === 'assets' ? { color: 'var(--nw-accent)' } : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <Briefcase className="w-4 h-4" />
                  <span>Assets</span>
                </div>
                <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                  {assetSummary?.taggedAssets ?? 0}
                </span>
              </button>

              <button
                onClick={() => handleNav('scanner')}
                className={navItemClass('scanner', false)}
                style={activePage === 'scanner' ? { color: 'var(--nw-accent)' } : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <Radar className="w-4 h-4" />
                  <span>Scanner</span>
                </div>
              </button>
            </div>
          </div>

          <div>
            <div className="px-2 text-[10px] font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider mb-1">
              Workspace
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => handleNav('events')}
                className={navItemClass('events', false)}
                style={activePage === 'events' ? { color: 'var(--nw-accent)' } : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4" />
                  <span>Events</span>
                </div>
                <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                  {events.length}
                </span>
              </button>

              <button
                onClick={() => handleNav('themes')}
                className={navItemClass('themes', false)}
                style={activePage === 'themes' ? { color: 'var(--nw-accent)' } : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <Palette className="w-4 h-4" />
                  <span>Themes</span>
                </div>
                <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
                  {THEME_CATALOG.length}
                </span>
              </button>
            </div>
          </div>
        </nav>
      </div>

      {/* Bottom Area */}
      <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
        <div className="px-2.5 py-2 rounded-[var(--nw-radius)] bg-neutral-100 dark:bg-neutral-800/70 border border-neutral-200/80 dark:border-neutral-700/60 text-[11px]">
          <div className="flex items-center gap-1.5 text-neutral-800 dark:text-neutral-200 font-semibold mb-0.5">
            <ShieldCheck className="w-3.5 h-3.5 nw-accent-text" />
            <span>Local Engine</span>
          </div>
          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 leading-tight">
            Zero cloud or telemetry. Data stays on this host.
          </p>
        </div>

        <button
          onClick={() => handleNav('settings')}
          className={navItemClass('settings', false)}
          style={activePage === 'settings' ? { color: 'var(--nw-accent)' } : undefined}
        >
          <div className="flex items-center gap-2.5">
            <Settings className="w-4 h-4" />
            <span>Settings &amp; Privacy</span>
          </div>
        </button>

        <div className="px-2 pt-1 flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
          <div className="flex items-center gap-1.5 truncate">
            <Wifi className="w-3 h-3 nw-accent-text shrink-0" />
            <span className="truncate">{networkInfo?.interfaceName || 'Detecting...'}</span>
          </div>
          <span className="tabular-nums shrink-0">{networkInfo?.localIp || '—'}</span>
        </div>

        <div className="pt-2 border-t border-neutral-200/80 dark:border-neutral-800">
          <div className="px-2.5 py-1.5 rounded-[var(--nw-radius)] bg-neutral-200/60 dark:bg-neutral-800/60 border border-neutral-300/50 dark:border-neutral-700/70 flex items-center justify-between">
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-neutral-800 dark:text-neutral-200 truncate leading-tight flex items-center gap-1.5">
                <span>NETWATCH</span>
                <span className="font-mono text-[9px] font-normal text-neutral-500 dark:text-neutral-400">v0.2.0</span>
              </div>
              <div className="text-[9px] text-neutral-500 dark:text-neutral-400 truncate leading-tight">
                By <span className="font-semibold text-neutral-700 dark:text-neutral-300">Alwkala</span>
              </div>
            </div>
            <a
              href="https://github.com/alwkala/NETWATCH"
              target="_blank"
              rel="noopener noreferrer"
              className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-300/50 dark:hover:bg-neutral-700/50 rounded transition-colors"
              title="View source on GitHub"
            >
              <Github className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Sidebar (Full 224px or Slim 64px Icon Rail) */}
      {!hideDesktop && (
        <aside
          className={`hidden md:flex shrink-0 nw-surface border-r border-neutral-200 dark:border-neutral-800 flex-col justify-between select-none transition-all duration-150 ${
            compactRail ? 'w-16' : 'w-56'
          }`}
          style={{ borderRadius: 0 }}
        >
          {compactRail ? renderCompactRail() : renderContent(false)}
        </aside>
      )}

      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 md:hidden transition-opacity"
          onClick={onMobileClose}
          aria-hidden="true"
        />
      )}

      {/* Mobile Slide-Over Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 w-64 bg-neutral-50 dark:bg-neutral-900 border-r border-neutral-200 dark:border-neutral-800 flex flex-col justify-between select-none z-50 transition-transform duration-200 ease-in-out md:hidden shadow-2xl ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {renderContent(true)}
      </aside>
    </>
  );
};

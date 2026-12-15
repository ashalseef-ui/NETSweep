import React from 'react';
import { useNetwork } from '../../context/NetworkContext';
import { useTheme } from '../../context/ThemeContext';
import {
  RotateCw,
  Radar,
  Wifi,
  ChevronRight,
  Sun,
  Moon,
  Menu,
  Palette,
  Search,
  Trash2
} from 'lucide-react';

interface TopBarProps {
  onToggleMobileMenu?: () => void;
  onOpenCommandPalette?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onToggleMobileMenu, onOpenCommandPalette }) => {
  const {
    activePage,
    selectedDevice,
    networkInfo,
    isScanning,
    scanProgress,
    startScan,
    refresh,
    navigateTo,
    clearHistory
  } = useNetwork();
  const { theme, toggleTheme, activeTheme } = useTheme();

  const getPageTitle = () => {
    switch (activePage) {
      case 'dashboard':
        return 'Network Overview';
      case 'devices':
        return 'Devices Inventory';
      case 'device-details':
        return 'Device Inspector';
      case 'network':
        return 'Topology & Interfaces';
      case 'subnets':
        return 'Subnets & VLAN IPAM';
      case 'neighbors':
        return 'Neighbor Devices';
      case 'assets':
        return 'IT Asset Management';
      case 'scanner':
        return 'Network Scanner';
      case 'events':
        return 'Activity History';
      case 'themes':
        return 'Themes Studio';
      case 'settings':
        return 'Settings & Privacy';
      default:
        return 'SeefScan';
    }
  };

  return (
    <div
      className="h-13 shrink-0 nw-surface border-b px-3 md:px-6 flex items-center justify-between transition-colors"
      style={{ borderRadius: 0 }}
    >
      {/* Left: Mobile menu toggle + Title */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={onToggleMobileMenu}
          className="p-1.5 md:hidden text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-[var(--nw-radius)] border border-neutral-200 dark:border-neutral-700 transition-colors shrink-0"
          title="Open navigation menu"
          aria-label="Open navigation menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        <h1 className="text-sm md:text-base font-bold text-neutral-900 dark:text-neutral-100 tracking-tight truncate font-[family-name:var(--font-display)]">
          {getPageTitle()}
        </h1>
        {activePage === 'device-details' && selectedDevice && (
          <div className="flex items-center gap-1.5 text-xs text-neutral-400">
            <ChevronRight className="w-3.5 h-3.5" />
            <button
              onClick={() => navigateTo('devices')}
              className="hover:underline hover:text-neutral-700 dark:hover:text-neutral-200"
            >
              Devices
            </button>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="font-mono text-neutral-700 dark:text-neutral-300 font-medium">
              {selectedDevice.name}
            </span>
          </div>
        )}
      </div>

      {/* Right: Current network indicator & actions */}
      <div className="flex items-center gap-2.5">
        <div className="hidden lg:flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 px-3 py-1.5 rounded-[var(--nw-radius)] bg-neutral-100 dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700 font-mono">
          <Wifi className="w-3.5 h-3.5 nw-accent-text" />
          <span className="font-sans font-medium text-neutral-800 dark:text-neutral-200">
            {networkInfo?.ssid || networkInfo?.interfaceName || 'Detecting...'}
          </span>
          <span className="text-neutral-400 dark:text-neutral-600">·</span>
          <span>{networkInfo?.subnet || '—'}</span>
        </div>

        {onOpenCommandPalette && (
          <button
            onClick={onOpenCommandPalette}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-[var(--nw-radius)] border border-neutral-200 dark:border-neutral-700 transition-colors"
            title="Command Jump (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="font-mono text-[10px] opacity-75">⌘K</span>
          </button>
        )}

        <button
          onClick={() => navigateTo('themes')}
          className={`p-1.5 rounded-[var(--nw-radius)] border transition-colors ${
            activePage === 'themes'
              ? 'border-neutral-400 dark:border-neutral-500 bg-neutral-100 dark:bg-neutral-800'
              : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
          title={`Themes Studio (${activeTheme.name})`}
          aria-label="Open Themes Studio"
        >
          <Palette className="w-4 h-4 nw-accent-text" />
        </button>

        <button
          onClick={() => refresh()}
          disabled={isScanning}
          className="p-1.5 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-[var(--nw-radius)] border border-neutral-200 dark:border-neutral-700 transition-colors disabled:opacity-50"
          title="Refresh ARP/NDP cache"
          aria-label="Refresh network data"
        >
          <RotateCw className="w-4 h-4" />
        </button>

        <button
          onClick={toggleTheme}
          className="p-1.5 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-[var(--nw-radius)] border border-neutral-200 dark:border-neutral-700 transition-colors"
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
          aria-label="Toggle color theme"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-neutral-600" />
          )}
        </button>

        {activePage !== 'scanner' && (
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                if (window.confirm('Are you sure you want to clear all event history and activity logs?')) {
                  await clearHistory();
                }
              }}
              className="px-3 py-1.5 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-[var(--nw-radius)] border border-neutral-200 dark:border-neutral-700 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Clear all event history and activity logs"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-500" />
              <span>Clear History</span>
            </button>

            {isScanning ? (
              <button
                onClick={() => navigateTo('scanner')}
                className="px-3.5 py-1.5 text-white text-xs font-semibold rounded-[var(--nw-radius)] transition-colors shadow-xs flex items-center gap-2 nw-accent-bg whitespace-nowrap shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
                <span>Scanning... {scanProgress.progress}%</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  navigateTo('scanner');
                  startScan('quick');
                }}
                className="px-3.5 py-1.5 text-white text-xs font-semibold rounded-[var(--nw-radius)] transition-opacity hover:opacity-90 shadow-xs flex items-center gap-2 nw-accent-bg whitespace-nowrap shrink-0"
              >
                <Radar className="w-3.5 h-3.5" />
                <span>Scan</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

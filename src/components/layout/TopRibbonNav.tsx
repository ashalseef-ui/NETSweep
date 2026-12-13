import React from 'react';
import { AppPage, useNetwork } from '../../context/NetworkContext';
import { useTheme } from '../../context/ThemeContext';
import { Menu, Palette, Radar, RotateCw, Search } from 'lucide-react';

interface TopRibbonNavProps {
  onOpenCommandPalette: () => void;
  onToggleMobileMenu: () => void;
}

const RIBBON_LINKS: Array<{ page: AppPage; label: string }> = [
  { page: 'dashboard', label: 'Overview' },
  { page: 'devices', label: 'Devices' },
  { page: 'subnets', label: 'Subnets' },
  { page: 'neighbors', label: 'Neighbors' },
  { page: 'assets', label: 'Assets' },
  { page: 'scanner', label: 'Scanner' },
  { page: 'events', label: 'Events' },
  { page: 'themes', label: 'Themes' },
  { page: 'settings', label: 'Settings' },
];

export const TopRibbonNav: React.FC<TopRibbonNavProps> = ({
  onOpenCommandPalette,
  onToggleMobileMenu,
}) => {
  const { activePage, navigateTo, isScanning, scanProgress, startScan } = useNetwork();
  const { activeTheme } = useTheme();

  return (
    <header
      className="h-14 shrink-0 nw-surface border-b px-4 md:px-6 flex items-center justify-between gap-4 transition-colors"
      style={{ borderRadius: 0 }}
    >
      {/* Left: Brand Lockup */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={onToggleMobileMenu}
          className="p-1.5 md:hidden text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded border border-neutral-200 dark:border-neutral-700"
          aria-label="Open navigation"
        >
          <Menu className="w-4 h-4" />
        </button>

        <button
          onClick={() => navigateTo('dashboard')}
          className="flex items-center gap-2 text-left whitespace-nowrap shrink-0"
        >
          <img src="/favicon.svg" alt="NETWATCH" className="w-6 h-6 rounded" />
          <span className="text-sm font-bold tracking-tight font-[family-name:var(--font-display)] text-neutral-900 dark:text-neutral-100">
            NETWATCH
          </span>
        </button>
      </div>

      {/* Center: Clean Horizontal Single-Line Navigation */}
      <nav className="hidden md:flex items-center gap-1 overflow-x-auto no-scrollbar">
        {RIBBON_LINKS.map(link => {
          const isActive = activePage === link.page;
          return (
            <button
              key={link.page}
              onClick={() => navigateTo(link.page)}
              className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 rounded-[var(--nw-radius)] transition-colors ${
                isActive
                  ? 'bg-neutral-200/70 dark:bg-neutral-800 font-semibold text-neutral-900 dark:text-neutral-100'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800/50'
              }`}
              style={isActive ? { color: 'var(--nw-accent)' } : undefined}
            >
              {link.label}
            </button>
          );
        })}
      </nav>

      {/* Right: Command Jump + Quick Themes + Primary Scan */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenCommandPalette}
          className="hidden sm:inline-flex items-center gap-2 px-2.5 py-1.5 text-xs text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-[var(--nw-radius)] hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
          title="Open Command Jump (Ctrl+K)"
        >
          <Search className="w-3.5 h-3.5" />
          <span>Jump</span>
          <span className="font-mono text-[10px] opacity-70">⌘K</span>
        </button>

        <button
          onClick={() => navigateTo('themes')}
          className="p-1.5 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-[var(--nw-radius)] transition-colors"
          title={`Theme Studio (${activeTheme.name})`}
          aria-label="Open Themes Studio"
        >
          <Palette className="w-4 h-4 nw-accent-text" />
        </button>

        {isScanning ? (
          <button
            onClick={() => navigateTo('scanner')}
            className="px-3.5 py-1.5 text-white text-xs font-semibold rounded-[var(--nw-radius)] flex items-center gap-1.5 whitespace-nowrap shrink-0 nw-accent-bg"
          >
            <RotateCw className="w-3.5 h-3.5 animate-spin" />
            <span>{scanProgress.progress}%</span>
          </button>
        ) : (
          <button
            onClick={() => {
              navigateTo('scanner');
              startScan('quick');
            }}
            className="px-3.5 py-1.5 text-white text-xs font-semibold rounded-[var(--nw-radius)] flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs hover:opacity-90 transition-opacity nw-accent-bg"
          >
            <Radar className="w-3.5 h-3.5" />
            <span>Scan</span>
          </button>
        )}
      </div>
    </header>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { useNetwork } from '../../context/NetworkContext';
import { useTheme } from '../../context/ThemeContext';
import { THEME_CATALOG } from '../../themes/themeCatalog';
import { ArrowRight, Palette, Radar, Search, X } from 'lucide-react';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const { navigateTo, startScan, devices, selectDevice } = useNetwork();
  const { setThemeId, themeId } = useTheme();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const actions = useMemo(() => {
    const pages: Array<{ id: string; group: string; label: string; hint: string; run: () => void }> = [
      { id: 'nav-dashboard', group: 'Navigate', label: 'Network Overview', hint: 'Dashboard', run: () => navigateTo('dashboard') },
      { id: 'nav-devices', group: 'Navigate', label: 'Devices Inventory', hint: `${devices.length} hosts`, run: () => navigateTo('devices') },
      { id: 'nav-subnets', group: 'Navigate', label: 'Subnets & VLAN IPAM', hint: 'CIDRs', run: () => navigateTo('subnets') },
      { id: 'nav-neighbors', group: 'Navigate', label: 'Neighbors & Switch Ports', hint: 'ARP / SNMP / LLDP', run: () => navigateTo('neighbors') },
      { id: 'nav-assets', group: 'Navigate', label: 'IT Asset Management', hint: 'Inventory', run: () => navigateTo('assets') },
      { id: 'nav-scanner', group: 'Navigate', label: 'Network Scanner', hint: 'Live Sweep', run: () => navigateTo('scanner') },
      { id: 'nav-events', group: 'Navigate', label: 'Activity History', hint: 'Events', run: () => navigateTo('events') },
      { id: 'nav-themes', group: 'Navigate', label: 'Themes Studio', hint: `${THEME_CATALOG.length} UI/UX Themes`, run: () => navigateTo('themes') },
      { id: 'nav-settings', group: 'Navigate', label: 'Settings & Database', hint: 'SQLite WAL', run: () => navigateTo('settings') },
      {
        id: 'act-quick-scan',
        group: 'Actions',
        label: 'Run Quick Subnet Discovery',
        hint: '64 workers',
        run: () => {
          navigateTo('scanner');
          startScan('quick');
        },
      },
      {
        id: 'act-full-scan',
        group: 'Actions',
        label: 'Run Full Discovery + Banner Inspection',
        hint: 'Ports + TLS/SSH',
        run: () => {
          navigateTo('scanner');
          startScan('full');
        },
      },
      ...THEME_CATALOG.map(t => ({
        id: `theme-${t.id}`,
        group: 'Switch Theme',
        label: `Activate ${t.name}`,
        hint: t.id === themeId ? 'Active' : t.tagline,
        run: () => setThemeId(t.id, true),
      })),
      ...devices.slice(0, 6).map(d => ({
        id: `dev-${d.id}`,
        group: 'Device',
        label: d.customAlias || d.name,
        hint: `${d.ip} · ${d.mac}`,
        run: () => selectDevice(d.id),
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return pages.slice(0, 14);
    return pages.filter(
      a =>
        a.label.toLowerCase().includes(q) ||
        a.hint.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q)
    );
  }, [query, devices, themeId, navigateTo, startScan, setThemeId, selectDevice]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-xl nw-surface border shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
          <Search className="w-4 h-4 text-neutral-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && actions[0]) {
                actions[0].run();
                onClose();
              }
            }}
            placeholder="Jump to page, device, scan action, or theme..."
            className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-hidden"
          />
          <button
            onClick={onClose}
            className="p-1 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            aria-label="Close quick jump"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/70">
          {actions.length === 0 ? (
            <div className="p-6 text-center text-xs text-neutral-400">
              No matching pages, themes, or devices.
            </div>
          ) : (
            actions.map(act => (
              <button
                key={act.id}
                onClick={() => {
                  act.run();
                  onClose();
                }}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800/70 transition-colors text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {act.group === 'Switch Theme' ? (
                    <Palette className="w-3.5 h-3.5 nw-accent-text shrink-0" />
                  ) : act.group === 'Actions' ? (
                    <Radar className="w-3.5 h-3.5 nw-accent-text shrink-0" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  )}
                  <span className="font-medium text-neutral-900 dark:text-neutral-100 truncate">
                    {act.label}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono text-neutral-400">
                  <span>{act.group}</span>
                  <span>·</span>
                  <span>{act.hint}</span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

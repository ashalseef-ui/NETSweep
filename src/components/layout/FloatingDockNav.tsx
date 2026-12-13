import React from 'react';
import { AppPage, useNetwork } from '../../context/NetworkContext';
import {
  LayoutDashboard,
  HardDrive,
  Network,
  Layers,
  Waypoints,
  Briefcase,
  Radar,
  Clock,
  Palette,
  Settings,
} from 'lucide-react';

export const FloatingDockNav: React.FC = () => {
  const { activePage, navigateTo, devices } = useNetwork();
  const newCount = devices.filter(d => d.isNew).length;

  const items: Array<{ page: AppPage; label: string; icon: React.ReactNode; badge?: boolean }> = [
    { page: 'dashboard', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { page: 'devices', label: 'Devices', icon: <HardDrive className="w-4 h-4" />, badge: newCount > 0 },
    { page: 'network', label: 'Topology', icon: <Network className="w-4 h-4" /> },
    { page: 'subnets', label: 'Subnets', icon: <Layers className="w-4 h-4" /> },
    { page: 'neighbors', label: 'Neighbors', icon: <Waypoints className="w-4 h-4" /> },
    { page: 'assets', label: 'Assets', icon: <Briefcase className="w-4 h-4" /> },
    { page: 'scanner', label: 'Scanner', icon: <Radar className="w-4 h-4" /> },
    { page: 'events', label: 'Events', icon: <Clock className="w-4 h-4" /> },
    { page: 'themes', label: 'Themes', icon: <Palette className="w-4 h-4" /> },
    { page: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 hidden md:block">
      <nav
        aria-label="Floating workspace dock"
        className="nw-surface border px-2 py-1.5 flex items-center gap-1 shadow-2xl"
        style={{
          backdropFilter: 'blur(18px)',
          borderRadius: 'calc(var(--nw-radius) + 4px)',
        }}
      >
        {items.map(item => {
          const isActive = activePage === item.page;
          return (
            <button
              key={item.page}
              onClick={() => navigateTo(item.page)}
              className={`group relative flex flex-col items-center justify-center px-3 py-1.5 rounded-[var(--nw-radius)] transition-all duration-150 ${
                isActive
                  ? 'bg-neutral-200/80 dark:bg-white/10 text-neutral-900 dark:text-white'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100/80 dark:hover:bg-white/5'
              }`}
              style={isActive ? { color: 'var(--nw-accent)' } : undefined}
              title={item.label}
            >
              {item.icon}
              <span className="text-[10px] font-medium mt-0.5 whitespace-nowrap">
                {item.label}
              </span>
              {item.badge && (
                <span className="absolute top-1 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-500" />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};

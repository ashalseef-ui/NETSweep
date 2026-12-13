import React, { useEffect, useState } from 'react';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { NetworkProvider, useNetwork } from './context/NetworkContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { TopRibbonNav } from './components/layout/TopRibbonNav';
import { FloatingDockNav } from './components/layout/FloatingDockNav';
import { CommandPalette } from './components/layout/CommandPalette';
import { Dashboard } from './pages/Dashboard';
import { Devices } from './pages/Devices';
import { DeviceDetails } from './pages/DeviceDetails';
import { Network } from './pages/Network';
import { Subnets } from './pages/Subnets';
import { Neighbors } from './pages/Neighbors';
import { Assets } from './pages/Assets';
import { Scanner } from './pages/Scanner';
import { Events } from './pages/Events';
import { Themes } from './pages/Themes';
import { Settings } from './pages/Settings';
import { NetworkService } from './services/NetworkService';

const MainContent: React.FC<{ dockPadding: boolean }> = ({ dockPadding }) => {
  const { activePage } = useNetwork();

  return (
    <main className={`flex-1 overflow-y-auto nw-canvas transition-colors ${dockPadding ? 'pb-24' : ''}`}>
      {(() => {
        switch (activePage) {
          case 'dashboard':
            return <Dashboard />;
          case 'devices':
            return <Devices />;
          case 'device-details':
            return <DeviceDetails />;
          case 'network':
            return <Network />;
          case 'subnets':
            return <Subnets />;
          case 'neighbors':
            return <Neighbors />;
          case 'assets':
            return <Assets />;
          case 'scanner':
            return <Scanner />;
          case 'events':
            return <Events />;
          case 'themes':
            return <Themes />;
          case 'settings':
            return <Settings />;
          default:
            return <Dashboard />;
        }
      })()}
    </main>
  );
};

const AppShell: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const { layoutMode } = useTheme();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const usesHorizontalNav = layoutMode === 'top-ribbon';
  const usesFloatingDock = layoutMode === 'floating-dock';

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden nw-canvas font-sans text-neutral-900 dark:text-neutral-100 transition-colors">
      <div className="flex flex-1 overflow-hidden relative">
        <Sidebar
          mobileOpen={mobileMenuOpen}
          onMobileClose={() => setMobileMenuOpen(false)}
          compactRail={layoutMode === 'rail-dock'}
          hideDesktop={usesHorizontalNav || usesFloatingDock}
        />

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {usesHorizontalNav ? (
            <TopRibbonNav
              onToggleMobileMenu={() => setMobileMenuOpen(v => !v)}
              onOpenCommandPalette={() => setCmdOpen(true)}
            />
          ) : (
            <TopBar
              onToggleMobileMenu={() => setMobileMenuOpen(v => !v)}
              onOpenCommandPalette={() => setCmdOpen(true)}
            />
          )}
          <MainContent dockPadding={usesFloatingDock} />
        </div>
      </div>

      {usesFloatingDock && <FloatingDockNav />}
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
};

export default function App({ service, startupError }: { service?: NetworkService; startupError?: string }) {
  return (
    <ThemeProvider>
      <NetworkProvider service={service} startupError={startupError}>
        <AppShell />
      </NetworkProvider>
    </ThemeProvider>
  );
}

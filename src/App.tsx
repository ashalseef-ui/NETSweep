import React, { lazy, Suspense, useEffect, useState } from 'react';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { NetworkProvider, useNetwork } from './context/NetworkContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { TopRibbonNav } from './components/layout/TopRibbonNav';
import { FloatingDockNav } from './components/layout/FloatingDockNav';
import { CommandPalette } from './components/layout/CommandPalette';
import { NetworkService } from './services/NetworkService';

const Dashboard = lazy(() => import('./pages/Dashboard').then(module => ({ default: module.Dashboard })));
const Devices = lazy(() => import('./pages/Devices').then(module => ({ default: module.Devices })));
const DeviceDetails = lazy(() => import('./pages/DeviceDetails').then(module => ({ default: module.DeviceDetails })));
const Network = lazy(() => import('./pages/Network').then(module => ({ default: module.Network })));
const Subnets = lazy(() => import('./pages/Subnets').then(module => ({ default: module.Subnets })));
const Neighbors = lazy(() => import('./pages/Neighbors').then(module => ({ default: module.Neighbors })));
const Assets = lazy(() => import('./pages/Assets').then(module => ({ default: module.Assets })));
const Scanner = lazy(() => import('./pages/Scanner').then(module => ({ default: module.Scanner })));
const Events = lazy(() => import('./pages/Events').then(module => ({ default: module.Events })));
const Themes = lazy(() => import('./pages/Themes').then(module => ({ default: module.Themes })));
const Settings = lazy(() => import('./pages/Settings').then(module => ({ default: module.Settings })));

const MainContent: React.FC<{ dockPadding: boolean }> = ({ dockPadding }) => {
  const { activePage } = useNetwork();
  let page = <Dashboard />;

  switch (activePage) {
    case 'devices':
      page = <Devices />;
      break;
    case 'device-details':
      page = <DeviceDetails />;
      break;
    case 'network':
      page = <Network />;
      break;
    case 'subnets':
      page = <Subnets />;
      break;
    case 'neighbors':
      page = <Neighbors />;
      break;
    case 'assets':
      page = <Assets />;
      break;
    case 'scanner':
      page = <Scanner />;
      break;
    case 'events':
      page = <Events />;
      break;
    case 'themes':
      page = <Themes />;
      break;
    case 'settings':
      page = <Settings />;
      break;
  }

  return (
    <main className={`flex-1 overflow-y-auto nw-canvas transition-colors ${dockPadding ? 'pb-24' : ''}`}>
      <Suspense fallback={<div className="p-6 text-sm text-neutral-500" role="status">Loading page...</div>}>
        {page}
      </Suspense>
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

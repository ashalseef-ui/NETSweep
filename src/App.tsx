import React, { useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { NetworkProvider, useNetwork } from './context/NetworkContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { Dashboard } from './pages/Dashboard';
import { Devices } from './pages/Devices';
import { DeviceDetails } from './pages/DeviceDetails';
import { Network } from './pages/Network';
import { Subnets } from './pages/Subnets';
import { Neighbors } from './pages/Neighbors';
import { Assets } from './pages/Assets';
import { Scanner } from './pages/Scanner';
import { Events } from './pages/Events';
import { Settings } from './pages/Settings';
import { NetworkService } from './services/NetworkService';

const MainContent: React.FC = () => {
  const { activePage } = useNetwork();

  return (
    <main className="flex-1 overflow-y-auto bg-neutral-100/60 dark:bg-neutral-900/60">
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

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-neutral-100 dark:bg-neutral-950 font-sans text-neutral-900 dark:text-neutral-100">
      <div className="flex flex-1 overflow-hidden relative">
        <Sidebar
          mobileOpen={mobileMenuOpen}
          onMobileClose={() => setMobileMenuOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <TopBar onToggleMobileMenu={() => setMobileMenuOpen(v => !v)} />
          <MainContent />
        </div>
      </div>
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

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import { promisify } from 'node:util';
import type { NeighborConflict, NeighborEntry, NeighborSnapshot, WireDevice } from './types.ts';
import { isRandomizedMac, lookupVendor, normalizeMac } from './oui.ts';

const execFileAsync = promisify(execFile);

async function runCmd(file: string, args: string[], timeoutMs = 2000): Promise<string> {
  try {
    const { stdout } = await execFileAsync(file, args, {
      timeout: timeoutMs,
      windowsHide: true,
    });
    return stdout || '';
  } catch {
    return '';
  }
}

function normalizeNeighborState(raw?: string): NeighborEntry['state'] {
  const s = (raw || '').trim().toUpperCase();
  switch (s) {
    case 'REACHABLE':
    case 'STALE':
    case 'DELAY':
    case 'PROBE':
    case 'PERMANENT':
    case 'DYNAMIC':
    case 'STATIC':
    case 'INCOMPLETE':
      return s;
    default:
      return 'UNKNOWN';
  }
}

function isUsableMac(mac: string): boolean {
  if (!mac || mac === '00:00:00:00:00:00' || mac === 'FF:FF:FF:FF:FF:FF' || mac === '—') return false;
  if (mac.startsWith('01:00:5E:') || mac.startsWith('33:33:')) return false;
  return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac);
}

interface RawNeighbor {
  ip: string;
  mac: string;
  family: 'IPv4' | 'IPv6';
  interfaceName: string;
  state: NeighborEntry['state'];
  discoverySource: NeighborEntry['discoverySource'];
  isRouteHop?: boolean;
}

async function collectLinuxNeighbors(): Promise<RawNeighbor[]> {
  const rows: RawNeighbor[] = [];

  // 1. `ip neigh show` (covers IPv4 ARP & IPv6 NDP + exact kernel states)
  const ipNeighOut = await runCmd('ip', ['neigh', 'show'], 2000);
  for (const line of ipNeighOut.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    const ip = parts[0];
    if (!net.isIP(ip)) continue;
    const family: 'IPv4' | 'IPv6' = net.isIPv6(ip) ? 'IPv6' : 'IPv4';

    const devIdx = parts.indexOf('dev');
    const interfaceName = devIdx !== -1 && parts[devIdx + 1] ? parts[devIdx + 1] : 'default';

    const lladdrIdx = parts.indexOf('lladdr');
    const mac = lladdrIdx !== -1 && parts[lladdrIdx + 1] ? normalizeMac(parts[lladdrIdx + 1]) : '—';

    const stateToken = parts[parts.length - 1];
    const state = normalizeNeighborState(stateToken);
    if (mac === '—' && (stateToken || '').toUpperCase() === 'FAILED') continue;

    rows.push({
      ip,
      mac: isUsableMac(mac) ? mac : '—',
      family,
      interfaceName,
      state,
      discoverySource: family === 'IPv6' ? 'NDP' : 'ARP',
    });
  }

  // 2. `/proc/net/arp` fallback/complement
  if (fs.existsSync('/proc/net/arp')) {
    try {
      const content = fs.readFileSync('/proc/net/arp', 'utf-8');
      for (const line of content.split('\n').slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 6) {
          const ip = cols[0];
          const flags = cols[2];
          const mac = normalizeMac(cols[3]);
          const iface = cols[5] || 'default';
          if (net.isIPv4(ip) && isUsableMac(mac)) {
            rows.push({
              ip,
              mac,
              family: 'IPv4',
              interfaceName: iface,
              state: flags === '0x6' ? 'PERMANENT' : flags === '0x2' ? 'REACHABLE' : 'STALE',
              discoverySource: 'ARP',
            });
          }
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. `ip route show` next-hop routers
  const routeOut = await runCmd('ip', ['route', 'show'], 1500);
  for (const line of routeOut.split(/\r?\n/)) {
    const m = line.match(/\bvia\s+(\d+\.\d+\.\d+\.\d+)\s+dev\s+(\S+)/);
    if (m) {
      rows.push({
        ip: m[1],
        mac: '—',
        family: 'IPv4',
        interfaceName: m[2],
        state: 'REACHABLE',
        discoverySource: 'Route',
        isRouteHop: true,
      });
    }
  }

  return rows;
}

async function collectMacNeighbors(): Promise<RawNeighbor[]> {
  const rows: RawNeighbor[] = [];
  const arpOut = await runCmd('arp', ['-an'], 2500);
  for (const line of arpOut.split(/\r?\n/)) {
    const m = line.match(/\((\d+\.\d+\.\d+\.\d+)\)\s+at\s+([0-9a-fA-F:]+|\(incomplete\))\s+on\s+(\S+)/);
    if (m) {
      const ip = m[1];
      const macRaw = m[2].includes('incomplete') ? '—' : normalizeMac(m[2]);
      const iface = m[3];
      const isPerm = line.toLowerCase().includes('permanent');
      rows.push({
        ip,
        mac: isUsableMac(macRaw) ? macRaw : '—',
        family: 'IPv4',
        interfaceName: iface,
        state: macRaw === '—' ? 'INCOMPLETE' : isPerm ? 'PERMANENT' : 'DYNAMIC',
        discoverySource: 'ARP',
      });
    }
  }

  const ndpOut = await runCmd('ndp', ['-an'], 2000);
  for (const line of ndpOut.split(/\r?\n/).slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length >= 4 && net.isIPv6(cols[0].split('%')[0])) {
      const ip = cols[0].split('%')[0];
      const mac = normalizeMac(cols[1]);
      if (!isUsableMac(mac)) continue;
      rows.push({
        ip,
        mac,
        family: 'IPv6',
        interfaceName: cols[2] || 'en0',
        state: normalizeNeighborState(cols[4]),
        discoverySource: 'NDP',
      });
    }
  }
  return rows;
}

async function collectWindowsNeighbors(): Promise<RawNeighbor[]> {
  const rows: RawNeighbor[] = [];
  const arpOut = await runCmd('arp', ['-a'], 2500);
  let currentIface = 'Ethernet';
  for (const line of arpOut.split(/\r?\n/)) {
    const ifaceMatch = line.match(/Interface:\s+(\d+\.\d+\.\d+\.\d+)/i);
    if (ifaceMatch) {
      currentIface = ifaceMatch[1];
      continue;
    }
    const rowMatch = line.trim().match(/^(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F-]{17})\s+(\S+)/);
    if (rowMatch) {
      const ip = rowMatch[1];
      const mac = normalizeMac(rowMatch[2]);
      if (!isUsableMac(mac)) continue;
      rows.push({
        ip,
        mac,
        family: 'IPv4',
        interfaceName: currentIface,
        state: normalizeNeighborState(rowMatch[3]),
        discoverySource: 'ARP',
      });
    }
  }

  const ndpOut = await runCmd('netsh', ['interface', 'ipv6', 'show', 'neighbors'], 2500);
  let ndpIface = 'IPv6';
  for (const line of ndpOut.split(/\r?\n/)) {
    const ifaceHeader = line.match(/^Interface\s+\d+:\s+(.+)$/i);
    if (ifaceHeader) {
      ndpIface = ifaceHeader[1].trim();
      continue;
    }
    const cols = line.trim().split(/\s+/);
    if (cols.length >= 3 && net.isIPv6(cols[0]) && !cols[0].startsWith('ff')) {
      const mac = normalizeMac(cols[1]);
      if (!isUsableMac(mac)) continue;
      rows.push({
        ip: cols[0],
        mac,
        family: 'IPv6',
        interfaceName: ndpIface,
        state: normalizeNeighborState(cols[2]),
        discoverySource: 'NDP',
      });
    }
  }

  return rows;
}

export async function collectLiveNeighbors(
  devices: WireDevice[],
  gatewayIp?: string
): Promise<NeighborSnapshot> {
  const observedAt = new Date().toISOString();
  let raw: RawNeighbor[];

  if (process.platform === 'win32') {
    raw = await collectWindowsNeighbors();
  } else if (process.platform === 'darwin') {
    raw = await collectMacNeighbors();
  } else {
    raw = await collectLinuxNeighbors();
  }

  const deviceByMac = new Map<string, WireDevice>();
  const deviceByIp = new Map<string, WireDevice>();
  for (const d of devices) {
    if (d.mac && isUsableMac(d.mac)) deviceByMac.set(d.mac, d);
    deviceByIp.set(d.ip, d);
  }

  // Deduplicate by (ip, mac, interfaceName)
  const dedup = new Map<string, NeighborEntry>();
  const macsByIp = new Map<string, Set<string>>();

  for (const item of raw) {
    // Skip multicast/broadcast IPv4 addresses
    if (item.family === 'IPv4') {
      const firstOctet = Number(item.ip.split('.')[0]);
      if (firstOctet >= 224 || item.ip.endsWith('.255')) continue;
    }

    if (item.mac !== '—') {
      if (!macsByIp.has(item.ip)) macsByIp.set(item.ip, new Set());
      macsByIp.get(item.ip)!.add(item.mac);
    }

    const key = `${item.ip}|${item.mac}|${item.interfaceName}`;
    const existing = dedup.get(key);
    if (existing && existing.mac !== '—') continue;

    const linkedDevice = (item.mac !== '—' ? deviceByMac.get(item.mac) : undefined) || deviceByIp.get(item.ip);
    const isGw = Boolean(gatewayIp && item.ip === gatewayIp);
    const hasMac = isUsableMac(item.mac);

    dedup.set(key, {
      id: `nbr-${item.ip.replace(/[^a-zA-Z0-9]/g, '-')}-${item.interfaceName.replace(/[^a-zA-Z0-9]/g, '-')}`,
      ip: item.ip,
      mac: item.mac,
      family: item.family,
      interfaceName: item.interfaceName,
      state: item.state,
      vendor: hasMac ? lookupVendor(item.mac) : item.isRouteHop ? 'Next-Hop Router' : 'Unresolved',
      isRandomizedMac: hasMac ? isRandomizedMac(item.mac) : false,
      isGateway: isGw,
      hopType: isGw ? 'gateway' : item.isRouteHop ? 'route-hop' : 'direct-l2',
      discoverySource: item.discoverySource,
      hostname: linkedDevice?.hostname && linkedDevice.hostname !== linkedDevice.ip ? linkedDevice.hostname : undefined,
      deviceId: linkedDevice?.id,
      deviceName: linkedDevice ? linkedDevice.customAlias || linkedDevice.name : undefined,
      observedAt,
    });
  }

  // Merge route-hop entries if MAC already resolved on another record
  const mergedNeighbors = Array.from(dedup.values()).filter((entry, _idx, arr) => {
    if (entry.mac === '—' && entry.discoverySource === 'Route') {
      return !arr.some(other => other.ip === entry.ip && other.mac !== '—');
    }
    return true;
  });

  // Sort gateways & route hops first, then IPv4 before IPv6, then IP order
  mergedNeighbors.sort((a, b) => {
    if (a.isGateway !== b.isGateway) return a.isGateway ? -1 : 1;
    if (a.family !== b.family) return a.family === 'IPv4' ? -1 : 1;
    return a.ip.localeCompare(b.ip, undefined, { numeric: true });
  });

  const conflicts: NeighborConflict[] = [];
  for (const [ip, macSet] of macsByIp.entries()) {
    if (macSet.size > 1) {
      conflicts.push({
        ip,
        macs: Array.from(macSet),
        reason: `Multiple hardware MACs observed for ${ip} (possible IP conflict or ARP spoofing)`,
      });
    }
  }

  return {
    neighbors: mergedNeighbors,
    conflicts,
    observedAt,
  };
}

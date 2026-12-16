import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import dgram from 'node:dgram';
import dns from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import { promisify } from 'node:util';
import type { DeviceService, DiscoveryEvidence, NetworkInterfaceItem } from './types.ts';
import { normalizeMac } from './oui.ts';

const execFileAsync = promisify(execFile);

export function ipToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(p => Number.isNaN(p) || p < 0 || p > 255)) return 0;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

export function intToIp(n: number): string {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff].join('.');
}

export function netmaskToPrefix(netmask: string): number {
  const mask = ipToInt(netmask);
  let bits = 0;
  for (let i = 31; i >= 0; i--) {
    if ((mask & (1 << i)) !== 0) bits++;
    else break;
  }
  return bits;
}

export function computeBroadcast(ip: string, netmask: string): string {
  const ipInt = ipToInt(ip);
  const maskInt = ipToInt(netmask);
  if (!ipInt || !maskInt) return '';
  return intToIp((ipInt | (~maskInt >>> 0)) >>> 0);
}

export function computeNetworkAddress(ip: string, netmask: string): string {
  const ipInt = ipToInt(ip);
  const maskInt = ipToInt(netmask);
  if (!ipInt || !maskInt) return '';
  return intToIp((ipInt & maskInt) >>> 0);
}

export const PORT_SCAN_CONCURRENCY = 8;

/**
 * Returns the exact CIDR slice scanned by `enumerateScanTargets`.
 * Preserves interfaces with prefix longer than /24 (e.g. /25-/32) except /32
 * host routes, and scopes shorter prefixes (e.g. /16 or /20) to the host's local /24.
 */
export function enumerateLocalSliceCidr(localIp: string, netmask: string): string {
  const prefix = netmaskToPrefix(netmask);
  const ipInt = ipToInt(localIp);
  if (!ipInt) return `${localIp}/24`;
  if (prefix >= 24 && prefix <= 30) {
    const maskInt = ipToInt(netmask);
    const netInt = (ipInt & maskInt) >>> 0;
    return `${intToIp(netInt)}/${prefix}`;
  }
  const base = localIp.split('.').slice(0, 3).join('.');
  return `${base}.0/24`;
}

/**
 * Returns usable IPv4 target addresses for scanning.
 * Preserves interfaces with prefix longer than /24 (e.g. /25-/30);
 * if the subnet prefix is shorter than /24 (e.g. /16 or /20) or /32,
 * scopes the scan to the host's local /24 slice so sweeps complete rapidly.
 */
export function enumerateScanTargets(localIp: string, netmask: string): string[] {
  const prefix = netmaskToPrefix(netmask);
  const ipInt = ipToInt(localIp);
  if (!ipInt) return [];

  if (prefix >= 24 && prefix <= 30) {
    const maskInt = ipToInt(netmask);
    const netInt = (ipInt & maskInt) >>> 0;
    const bcastInt = (ipInt | (~maskInt >>> 0)) >>> 0;
    const targets: string[] = [];
    for (let addr = netInt + 1; addr < bcastInt; addr++) {
      targets.push(intToIp(addr >>> 0));
    }
    return targets;
  }

  // Fallback to the /24 containing localIp
  const base = localIp.split('.').slice(0, 3).join('.');
  const targets: string[] = [];
  for (let i = 1; i <= 254; i++) {
    targets.push(`${base}.${i}`);
  }
  return targets;
}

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

export async function detectDefaultGateway(localIp?: string): Promise<string> {
  if (process.platform === 'win32') {
    const routeOut = await runCmd('route', ['print', '0.0.0.0'], 2000);
    for (const line of routeOut.split(/\r?\n/)) {
      const m = line.trim().match(/^0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)\s+/);
      if (m && m[1] !== '0.0.0.0') return m[1];
    }
    const ipcfg = await runCmd('ipconfig', [], 2000);
    for (const line of ipcfg.split(/\r?\n/)) {
      const m = line.match(/Default Gateway.*?:\s*(\d+\.\d+\.\d+\.\d+)/i);
      if (m) return m[1];
    }
  } else if (process.platform === 'darwin') {
    const out = await runCmd('route', ['-n', 'get', 'default'], 1500);
    const m = out.match(/gateway:\s*(\d+\.\d+\.\d+\.\d+)/i);
    if (m) return m[1];
  } else {
    try {
      const procRoute = fs.readFileSync('/proc/net/route', 'utf-8');
      for (const line of procRoute.split('\n').slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 3 && cols[1] === '00000000' && cols[2] !== '00000000') {
          const hex = cols[2];
          if (hex.length === 8) {
            const b = [
              Number.parseInt(hex.slice(6, 8), 16),
              Number.parseInt(hex.slice(4, 6), 16),
              Number.parseInt(hex.slice(2, 4), 16),
              Number.parseInt(hex.slice(0, 2), 16),
            ];
            return b.join('.');
          }
        }
      }
    } catch {
      // fallback to `ip route`
    }
    const ipOut = await runCmd('ip', ['route', 'show', 'default'], 1500);
    const m = ipOut.match(/default via (\d+\.\d+\.\d+\.\d+)/);
    if (m) return m[1];
  }

  return localIp ? localIp.split('.').slice(0, 3).join('.') + '.1' : '';
}

export async function detectWifiSsid(): Promise<{ ssid?: string; speedMbps?: number }> {
  if (process.platform === 'win32') {
    const out = await runCmd('netsh', ['wlan', 'show', 'interfaces'], 1500);
    const ssidMatch = out.match(/^\s*SSID\s*:\s*(.+)$/m);
    const rateMatch = out.match(/Receive rate \(Mbps\)\s*:\s*([\d.]+)/i);
    const ssid = ssidMatch?.[1]?.trim();
    const speedMbps = rateMatch ? Math.round(Number(rateMatch[1])) : undefined;
    if (ssid && !ssid.toLowerCase().includes('not connected')) {
      return { ssid, speedMbps };
    }
  } else if (process.platform === 'linux') {
    const ssid = (await runCmd('iwgetid', ['-r'], 1000)).trim();
    if (ssid) return { ssid };
  }
  return {};
}

export interface DetectedHostNetwork {
  primaryInterface: NetworkInterfaceItem | null;
  interfaces: NetworkInterfaceItem[];
  localIp: string;
  gateway: string;
  netmask: string;
  subnet: string;
  broadcast: string;
  totalAddresses: number;
  dns: string[];
  ssid: string;
  networkName: string;
  interfaceName: string;
  interfaceType: 'Wi-Fi' | 'Ethernet' | 'VPN';
}

function scoreInterface(name: string, ip: string, gateway: string): number {
  const lower = name.toLowerCase();
  let score = 0;
  if (gateway && ip.split('.').slice(0, 3).join('.') === gateway.split('.').slice(0, 3).join('.')) {
    score += 100;
  }
  if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan') || lower.includes('en0')) {
    score += 40;
  } else if (lower.includes('eth') || lower.includes('ethernet') || lower.includes('enp') || lower.includes('ens')) {
    score += 35;
  }
  if (
    lower.includes('vethernet') ||
    lower.includes('virtualbox') ||
    lower.includes('vmware') ||
    lower.includes('hyper-v') ||
    lower.includes('docker') ||
    lower.includes('wsl') ||
    lower.includes('tailscale') ||
    lower.includes('zerotier') ||
    lower.includes('tun') ||
    lower.includes('tap')
  ) {
    score -= 50;
  }
  return score;
}

export async function inspectHostNetwork(): Promise<DetectedHostNetwork> {
  const raw = os.networkInterfaces();
  const gatewayHint = await detectDefaultGateway();
  const wifi = await detectWifiSsid();

  const candidates: Array<{
    item: NetworkInterfaceItem;
    netmask: string;
    broadcast: string;
    score: number;
  }> = [];

  let idx = 0;
  for (const [name, addrs] of Object.entries(raw)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      idx++;
      const lower = name.toLowerCase();
      const type: NetworkInterfaceItem['type'] =
        lower.includes('wl') || lower.includes('wi-fi') || lower.includes('wifi')
          ? 'Wi-Fi'
          : lower.includes('tun') || lower.includes('wg') || lower.includes('tailscale') || lower.includes('vpn')
          ? 'VPN'
          : 'Ethernet';

      const prefix = netmaskToPrefix(addr.netmask || '255.255.255.0');
      const netAddr = computeNetworkAddress(addr.address, addr.netmask || '255.255.255.0');
      const cidr = netAddr ? `${netAddr}/${prefix}` : addr.cidr || `${addr.address}/24`;
      const broadcast = computeBroadcast(addr.address, addr.netmask || '255.255.255.0');
      const fallbackGw = addr.address.split('.').slice(0, 3).join('.') + '.1';
      const sameSubnetGw =
        gatewayHint &&
        addr.address.split('.').slice(0, 3).join('.') === gatewayHint.split('.').slice(0, 3).join('.')
          ? gatewayHint
          : prefix <= 30 && fallbackGw !== addr.address
          ? fallbackGw
          : gatewayHint || '';

      const item: NetworkInterfaceItem = {
        id: `if-${idx}`,
        name,
        type,
        adapterName: `${os.platform() === 'win32' ? 'Windows' : os.type()} Adapter (${name})`,
        ip: addr.address,
        subnet: cidr,
        gateway: sameSubnetGw,
        mac: normalizeMac(addr.mac || '00:00:00:00:00:00'),
        status: 'Connected',
        speedMbps: type === 'Wi-Fi' && wifi.speedMbps ? wifi.speedMbps : type === 'Ethernet' ? 1000 : undefined,
        isDefault: false,
      };

      candidates.push({
        item,
        netmask: addr.netmask || '255.255.255.0',
        broadcast,
        score: scoreInterface(name, addr.address, gatewayHint),
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length > 0) {
    candidates[0].item.isDefault = true;
  }

  const primary = candidates[0];
  const localIp = primary?.item.ip || '127.0.0.1';
  const netmask = primary?.netmask || '255.255.255.0';
  const subnet = primary?.item.subnet || '127.0.0.0/8';
  const broadcast = primary?.broadcast || '';
  const gateway = primary?.item.gateway || gatewayHint || '';
  const prefix = netmaskToPrefix(netmask);
  const totalAddresses = prefix >= 24 && prefix <= 30 ? Math.max(0, Math.pow(2, 32 - prefix) - 2) : 254;

  let hostDns: string[] = [];
  try {
    hostDns = dns.getServers().filter(s => net.isIPv4(s)).slice(0, 3);
  } catch {
    hostDns = [];
  }

  const interfaceName = primary?.item.name || 'No active interface';
  const interfaceType = primary?.item.type || 'Ethernet';
  const ssid = interfaceType === 'Wi-Fi' && wifi.ssid ? wifi.ssid : interfaceName;

  return {
    primaryInterface: primary?.item || null,
    interfaces: candidates.map(c => c.item),
    localIp,
    gateway,
    netmask,
    subnet,
    broadcast,
    totalAddresses,
    dns: hostDns,
    ssid,
    networkName: wifi.ssid ? `${wifi.ssid} LAN` : `${os.hostname()} Local Network`,
    interfaceName,
    interfaceType,
  };
}

/**
 * RFC 5389 STUN Binding Request over UDP (Zero-HTTP-Egress public IP discovery).
 */
export async function discoverWanIpStun(timeoutMs = 1300): Promise<string | null> {
  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4');
    const txId = crypto.randomBytes(12);
    const req = Buffer.alloc(20);
    req.writeUInt16BE(0x0001, 0);
    req.writeUInt16BE(0x0000, 2);
    req.writeUInt32BE(0x2112a442, 4);
    txId.copy(req, 8);

    let settled = false;
    const finish = (ip: string | null) => {
      if (settled) return;
      settled = true;
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(ip);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);
    socket.on('error', () => {
      clearTimeout(timer);
      finish(null);
    });

    socket.on('message', msg => {
      clearTimeout(timer);
      try {
        if (msg.length < 20 || msg.readUInt32BE(4) !== 0x2112a442) return finish(null);
        const msgLen = msg.readUInt16BE(2);
        let offset = 20;
        const end = Math.min(msg.length, 20 + msgLen);
        while (offset + 4 <= end) {
          const attrType = msg.readUInt16BE(offset);
          const attrLen = msg.readUInt16BE(offset + 2);
          const valStart = offset + 4;
          if (valStart + attrLen > end) break;
          if (attrType === 0x0020 && attrLen >= 8 && msg[valStart + 1] === 0x01) {
            const xIp = msg.readUInt32BE(valStart + 4) ^ 0x2112a442;
            return finish(
              [(xIp >>> 24) & 0xff, (xIp >>> 16) & 0xff, (xIp >>> 8) & 0xff, xIp & 0xff].join('.')
            );
          }
          if (attrType === 0x0001 && attrLen >= 8 && msg[valStart + 1] === 0x01) {
            return finish(
              [msg[valStart + 4], msg[valStart + 5], msg[valStart + 6], msg[valStart + 7]].join('.')
            );
          }
          offset = valStart + ((attrLen + 3) & ~3);
        }
        finish(null);
      } catch {
        finish(null);
      }
    });

    socket.send(req, 19302, 'stun.l.google.com', err => {
      if (err) {
        clearTimeout(timer);
        finish(null);
      }
    });
  });
}

/**
 * Probes host reachability using OS ICMP ping, falling back to fast TCP knock
 * whenever ICMP times out, fails, or lacks permissions.
 * Both TCP connect and ECONNREFUSED/TCP RST confirm the host IP stack is alive.
 */
export async function pingHostLive(
  ip: string,
  timeoutMs = 500,
  signal?: AbortSignal,
  fallbackPorts: number[] = [80, 443]
): Promise<{ success: boolean; latencyMs: number }> {
  if (signal?.aborted) return { success: false, latencyMs: 0 };

  const start = Date.now();
  const isWin = process.platform === 'win32';
  const args = isWin
    ? ['-n', '1', '-w', String(timeoutMs), ip]
    : process.platform === 'darwin'
    ? ['-c', '1', '-W', String(timeoutMs), ip]
    : ['-c', '1', '-W', '1', ip];

  try {
    const { stdout } = await execFileAsync('ping', args, {
      timeout: Math.max(timeoutMs + 80, 320),
      windowsHide: true,
      signal,
    });
    const m = stdout.match(/time[=<]\s*([\d.]+)\s*ms/i);
    const rtt = m ? Math.max(1, Math.round(Number(m[1]))) : Math.max(1, Date.now() - start);
    return { success: true, latencyMs: rtt };
  } catch (err: unknown) {
    if (signal?.aborted || (err as { name?: string })?.name === 'AbortError') {
      return { success: false, latencyMs: 0 };
    }
    // ICMP timed out, unreachable, binary missing, or lacked raw socket permissions -> TCP knock fallback
    return tcpKnockAlive(ip, timeoutMs, signal, fallbackPorts);
  }
}

/**
 * Zero-subprocess host discovery (EDR-safe):
 * Avoids spawning hundreds of `ping.exe` child processes that trigger EDR behavioral alerts.
 * On directly attached L2 subnets, triggers OS kernel ARP resolution via a benign UDP nudge
 * plus safe web-port (80/443) TCP reachability checks (never probing SMB 445 or SSH 22).
 */
export async function probeHostZeroSubprocess(
  ip: string,
  timeoutMs = 350,
  isDirectlyAttached = true,
  signal?: AbortSignal,
  ports: number[] = [80, 443]
): Promise<{ success: boolean; latencyMs: number }> {
  if (signal?.aborted) return { success: false, latencyMs: 0 };

  if (isDirectlyAttached) {
    // Trigger kernel L2 ARP resolution without spawning any child process
    try {
      const sock = dgram.createSocket('udp4');
      sock.on('error', () => {
        try { sock.close(); } catch { /* ignore */ }
      });
      sock.send(Buffer.alloc(0), 33434, ip, () => {
        try { sock.close(); } catch { /* ignore */ }
      });
    } catch {
      // ignore UDP send failure
    }
  }

  return tcpKnockAlive(ip, timeoutMs, signal, ports);
}

async function tcpKnockAlive(
  ip: string,
  timeoutMs = 320,
  signal?: AbortSignal,
  ports: number[] = [80, 443]
): Promise<{ success: boolean; latencyMs: number }> {
  if (signal?.aborted) return { success: false, latencyMs: 0 };
  const results = await Promise.all(
    ports.map(
      port =>
        new Promise<{ alive: boolean; ms: number }>(resolve => {
          if (signal?.aborted) {
            resolve({ alive: false, ms: 0 });
            return;
          }
          const started = Date.now();
          const sock = new net.Socket();
          let settled = false;
          const onAbort = () => finish(false);
          const finish = (alive: boolean) => {
            if (settled) return;
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            sock.destroy();
            resolve({ alive, ms: Math.max(1, Date.now() - started) });
          };
          signal?.addEventListener('abort', onAbort, { once: true });
          sock.setTimeout(timeoutMs);
          sock.on('connect', () => finish(true));
          sock.on('timeout', () => finish(false));
          sock.on('error', (e: NodeJS.ErrnoException) => {
            // ECONNREFUSED / ECONNRESET proves the remote host kernel responded with TCP RST
            finish(e.code === 'ECONNREFUSED' || e.code === 'ECONNRESET');
          });
          sock.connect(port, ip);
        })
    )
  );
  const hit = results.find(r => r.alive);
  return hit ? { success: true, latencyMs: hit.ms } : { success: false, latencyMs: 0 };
}

/**
 * Reads the real OS ARP / neighbor cache after scanning so MAC addresses are populated.
 */
export async function readArpTable(): Promise<Map<string, string>> {
  const map = new Map<string, string>();

  if (process.platform === 'linux') {
    try {
      const content = fs.readFileSync('/proc/net/arp', 'utf-8');
      for (const line of content.split('\n').slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 4) {
          const ip = cols[0];
          const mac = normalizeMac(cols[3]);
          if (net.isIPv4(ip) && isValidUnicastMac(mac)) {
            map.set(ip, mac);
          }
        }
      }
    } catch {
      // fall through
    }
  }

  const out = await runCmd('arp', ['-a'], 2500);
  for (const line of out.split(/\r?\n/)) {
    const ipMatch = line.match(/(\d+\.\d+\.\d+\.\d+)/);
    const macMatch = line.match(/([0-9a-fA-F]{2}(?:[:-][0-9a-fA-F]{2}){5})/);
    if (ipMatch && macMatch) {
      const mac = normalizeMac(macMatch[1]);
      if (isValidUnicastMac(mac)) {
        map.set(ipMatch[1], mac);
      }
    }
  }

  return map;
}

function isValidUnicastMac(mac: string): boolean {
  if (!mac || mac === '00:00:00:00:00:00' || mac === 'FF:FF:FF:FF:FF:FF') return false;
  if (mac.startsWith('01:00:5E:') || mac.startsWith('33:33:')) return false;
  return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac);
}

export async function reverseDnsLookup(ip: string): Promise<string | null> {
  try {
    const names = await Promise.race([
      dns.promises.reverse(ip),
      new Promise<string[]>(resolve => setTimeout(() => resolve([]), 500)),
    ]);
    return names[0] || null;
  } catch {
    return null;
  }
}

function encodeDnsName(name: string): Buffer {
  const parts = name.split('.').filter(Boolean);
  const chunks: Buffer[] = [];
  for (const p of parts) {
    const b = Buffer.from(p, 'utf8');
    chunks.push(Buffer.from([b.length]), b);
  }
  chunks.push(Buffer.from([0]));
  return Buffer.concat(chunks);
}

function decodeDnsName(buf: Buffer, offset: number, depth = 0): { name: string; nextOffset: number } {
  if (depth > 8 || offset >= buf.length) return { name: '', nextOffset: offset + 1 };
  const labels: string[] = [];
  let pos = offset;
  let jumped = false;
  let endOffset = offset;

  while (pos < buf.length) {
    const len = buf[pos];
    if (len === 0) {
      if (!jumped) endOffset = pos + 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (pos + 1 >= buf.length) break;
      const ptr = ((len & 0x3f) << 8) | buf[pos + 1];
      if (!jumped) endOffset = pos + 2;
      const target = decodeDnsName(buf, ptr, depth + 1);
      if (target.name) labels.push(target.name);
      jumped = true;
      break;
    }
    pos += 1;
    if (pos + len > buf.length) break;
    labels.push(buf.subarray(pos, pos + len).toString('utf8'));
    pos += len;
    if (!jumped) endOffset = pos;
  }
  return { name: labels.join('.'), nextOffset: endOffset };
}

function resolveMulticastInterfaces(interfaceIps?: string[]): string[] {
  if (interfaceIps !== undefined) {
    return Array.from(new Set(interfaceIps.filter(ip => net.isIPv4(ip))));
  }
  const raw = os.networkInterfaces();
  const ips: string[] = [];
  for (const addrs of Object.values(raw)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal && net.isIPv4(addr.address)) {
        ips.push(addr.address);
      }
    }
  }
  return Array.from(new Set(ips));
}

function buildMdnsQueryPacket(serviceNames: string[]): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x0000, 0);
  header.writeUInt16BE(0x0000, 2);
  header.writeUInt16BE(serviceNames.length, 4);
  const chunks: Buffer[] = [header];
  for (const name of serviceNames) {
    const qName = encodeDnsName(name);
    const qTail = Buffer.alloc(4);
    qTail.writeUInt16BE(12, 0); // PTR
    qTail.writeUInt16BE(1, 2); // IN
    chunks.push(qName, qTail);
  }
  return Buffer.concat(chunks);
}

const MDNS_TXT_KEY_MAP: Record<string, string> = {
  model: 'txt_model',
  am: 'txt_am',
  md: 'txt_md',
  ty: 'txt_ty',
  product: 'txt_product',
  usb_mdl: 'txt_usb_mdl',
  usb_mfg: 'txt_usb_mfg',
  mfg: 'txt_mfg',
  manufacturer: 'txt_make',
  make: 'txt_make',
  osxvers: 'txt_osxvers',
  os: 'txt_os',
  serial: 'txt_serial',
  sn: 'txt_serial',
};

/**
 * Real UDP multicast mDNS / DNS-SD probe over 224.0.0.251:5353.
 * Sends probes explicitly out of each selected local interface and parses PTR, A, SRV, and TXT hardware records.
 */
export async function queryMdns(
  timeoutMs = 950,
  interfaceIps?: string[],
  signal?: AbortSignal
): Promise<Map<string, DiscoveryEvidence[]>> {
  const results = new Map<string, DiscoveryEvidence[]>();
  const targetIfaces = resolveMulticastInterfaces(interfaceIps);
  if (targetIfaces.length === 0 || signal?.aborted) return results;

  const now = new Date().toISOString();
  const pkt = buildMdnsQueryPacket([
    '_services._dns-sd._udp.local',
    '_device-info._tcp.local',
    '_airplay._tcp.local',
    '_googlecast._tcp.local',
    '_ipp._tcp.local',
    '_printer._tcp.local',
    '_smb._tcp.local',
    '_companion-link._tcp.local',
  ]);

  return new Promise(resolve => {
    const sockets: dgram.Socket[] = [];
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      signal?.removeEventListener('abort', finish);
      for (const sock of sockets) {
        try {
          sock.close();
        } catch {
          // ignore
        }
      }
      resolve(results);
    };

    const timer = setTimeout(finish, timeoutMs);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      finish();
    }, { once: true });

    for (const ifaceIp of targetIfaces) {
      const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sockets.push(socket);

      socket.on('error', () => {
        try {
          socket.close();
        } catch {
          // ignore single-interface bind failure
        }
      });

      socket.on('message', (msg, rinfo) => {
        try {
          if (msg.length < 12) return;
          const qdCount = msg.readUInt16BE(4);
          const anCount = msg.readUInt16BE(6);
          const nsCount = msg.readUInt16BE(8);
          const arCount = msg.readUInt16BE(10);
          let offset = 12;

          for (let i = 0; i < qdCount && offset < msg.length; i++) {
            const q = decodeDnsName(msg, offset);
            offset = q.nextOffset + 4;
          }

          const totalRRs = anCount + nsCount + arCount;
          for (let i = 0; i < totalRRs && offset + 10 <= msg.length; i++) {
            const rrName = decodeDnsName(msg, offset);
            offset = rrName.nextOffset;
            if (offset + 10 > msg.length) break;
            const rType = msg.readUInt16BE(offset);
            const rdLen = msg.readUInt16BE(offset + 8);
            offset += 10;
            if (offset + rdLen > msg.length) break;

            const ip = rinfo.address;
            if (!results.has(ip)) results.set(ip, []);
            const list = results.get(ip)!;

            if (rType === 12) {
              const ptrTarget = decodeDnsName(msg, offset).name;
              if (rrName.name.includes('_services._dns-sd._udp.local') && ptrTarget) {
                if (!list.some(e => e.key === 'service' && e.value === ptrTarget)) {
                  list.push({ source: 'mDNS', ip, key: 'service', value: ptrTarget, observedAt: now });
                }
              }
            } else if (rType === 1 && rrName.name.endsWith('.local')) {
              if (!list.some(e => e.key === 'hostname' && e.value === rrName.name)) {
                list.push({ source: 'mDNS', ip, key: 'hostname', value: rrName.name, observedAt: now });
              }
            } else if (rType === 16 && rdLen > 0) {
              let tOff = offset;
              const tEnd = offset + rdLen;
              while (tOff < tEnd) {
                const strLen = msg[tOff++];
                if (strLen === 0 || tOff + strLen > tEnd) break;
                const kv = msg.subarray(tOff, tOff + strLen).toString('utf8').trim();
                tOff += strLen;
                const eqIdx = kv.indexOf('=');
                if (eqIdx > 0) {
                  const rawKey = kv.slice(0, eqIdx).trim().toLowerCase();
                  const val = kv.slice(eqIdx + 1).trim();
                  const mappedKey = MDNS_TXT_KEY_MAP[rawKey];
                  if (mappedKey && val && val.length <= 120 && !list.some(e => e.key === mappedKey)) {
                    list.push({ source: 'mDNS', ip, key: mappedKey, value: val, observedAt: now });
                  }
                }
              }
            } else if (rType === 33 && rdLen > 6) {
              const srvTarget = decodeDnsName(msg, offset + 6).name;
              if (srvTarget.endsWith('.local') && !list.some(e => e.key === 'hostname' && e.value === srvTarget)) {
                list.push({ source: 'mDNS', ip, key: 'hostname', value: srvTarget, observedAt: now });
              }
            }
            offset += rdLen;
          }
        } catch {
          // ignore malformed packets
        }
      });

      socket.bind(0, ifaceIp, () => {
        try {
          socket.setMulticastInterface(ifaceIp);
        } catch {
          // ignore if interface restricts multicast sockopt
        }
        try {
          socket.send(pkt, 5353, '224.0.0.251');
        } catch {
          // ignore send errors on restricted interface
        }
      });
    }
  });
}

/**
 * Real UDP multicast SSDP / UPnP discovery over 239.255.255.250:1900.
 * Sends M-SEARCH explicitly out of each selected local interface.
 * Strict Zero-Fetch Location invariant: Location URLs are recorded only, never fetched.
 */
export async function querySsdp(
  timeoutMs = 1000,
  interfaceIps?: string[],
  signal?: AbortSignal
): Promise<Map<string, DiscoveryEvidence[]>> {
  const results = new Map<string, DiscoveryEvidence[]>();
  const targetIfaces = resolveMulticastInterfaces(interfaceIps);
  if (targetIfaces.length === 0 || signal?.aborted) return results;

  const now = new Date().toISOString();
  const probe = Buffer.from(
    'M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: ssdp:all\r\n\r\n',
    'utf8'
  );

  return new Promise(resolve => {
    const sockets: dgram.Socket[] = [];
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      signal?.removeEventListener('abort', finish);
      for (const sock of sockets) {
        try {
          sock.close();
        } catch {
          // ignore
        }
      }
      resolve(results);
    };

    const timer = setTimeout(finish, timeoutMs);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      finish();
    }, { once: true });

    for (const ifaceIp of targetIfaces) {
      const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sockets.push(socket);

      socket.on('error', () => {
        try {
          socket.close();
        } catch {
          // ignore single-interface bind failure
        }
      });

      socket.on('message', (msg, rinfo) => {
        const text = msg.toString('utf8');
        const ip = rinfo.address;
        if (!results.has(ip)) results.set(ip, []);
        const list = results.get(ip)!;

        for (const line of text.split(/\r?\n/)) {
          const sep = line.indexOf(':');
          if (sep === -1) continue;
          const k = line.slice(0, sep).trim().toLowerCase();
          const v = line.slice(sep + 1).trim();
          if (!v) continue;
          if ((k === 'st' || k === 'server' || k === 'location') && !list.some(e => e.key === k)) {
            list.push({ source: 'SSDP', ip, key: k, value: v, observedAt: now });
          }
        }
      });

      socket.bind(0, ifaceIp, () => {
        try {
          socket.setMulticastInterface(ifaceIp);
        } catch {
          // ignore if interface restricts multicast sockopt
        }
        try {
          socket.send(probe, 1900, '239.255.255.250');
        } catch {
          // ignore send errors on restricted interface
        }
      });
    }
  });
}

/**
 * Bounded, SSRF-safe UPnP Device Description XML inspector.
 * Strictly fetches HTTP URLs whose host matches the discovered local IP.
 */
function extractXmlTag(xml: string, tag: string): string | undefined {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!match) return undefined;
  const cleaned = match[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 120) : undefined;
}

export async function fetchSsdpHardwareDetails(
  ip: string,
  locationUrl: string,
  timeoutMs = 700,
  signal?: AbortSignal
): Promise<DiscoveryEvidence[]> {
  if (!locationUrl || signal?.aborted) return [];
  let parsed: URL;
  try {
    parsed = new URL(locationUrl);
  } catch {
    return [];
  }
  if (parsed.protocol !== 'http:' || parsed.hostname !== ip) {
    return [];
  }

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: { 'User-Agent': 'SeefScan/0.2' },
    });
    if (!res.ok) return [];
    const text = (await res.text()).slice(0, 32768);
    if (!text.includes('<')) return [];

    const now = new Date().toISOString();
    const out: DiscoveryEvidence[] = [];
    const manufacturer = extractXmlTag(text, 'manufacturer');
    const modelName = extractXmlTag(text, 'modelName');
    const modelNumber = extractXmlTag(text, 'modelNumber');
    const modelDesc = extractXmlTag(text, 'modelDescription');
    const serialNumber = extractXmlTag(text, 'serialNumber');
    const friendlyName = extractXmlTag(text, 'friendlyName');

    if (manufacturer) out.push({ source: 'SSDP', ip, key: 'upnp_manufacturer', value: manufacturer, observedAt: now });
    if (modelName) out.push({ source: 'SSDP', ip, key: 'upnp_model', value: modelName, observedAt: now });
    if (modelNumber) out.push({ source: 'SSDP', ip, key: 'upnp_model_number', value: modelNumber, observedAt: now });
    if (modelDesc) out.push({ source: 'SSDP', ip, key: 'upnp_description', value: modelDesc, observedAt: now });
    if (serialNumber) out.push({ source: 'SSDP', ip, key: 'upnp_serial', value: serialNumber, observedAt: now });
    if (friendlyName) out.push({ source: 'SSDP', ip, key: 'upnp_friendly_name', value: friendlyName, observedAt: now });

    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Real NetBIOS Name Service (NBSTAT) query on UDP 137.
 */
export async function queryNbns(
  ip: string,
  arpMac?: string,
  timeoutMs = 400
): Promise<DiscoveryEvidence[]> {
  const now = new Date().toISOString();

  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4');
    let closed = false;
    const finish = (ev: DiscoveryEvidence[]) => {
      if (closed) return;
      closed = true;
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(ev);
    };

    const timer = setTimeout(() => finish([]), timeoutMs);
    socket.on('error', () => {
      clearTimeout(timer);
      finish([]);
    });

    socket.on('message', msg => {
      clearTimeout(timer);
      try {
        if (msg.length < 57) return finish([]);
        const nameCount = msg[56];
        let offset = 57;
        let computerName = '';

        for (let i = 0; i < nameCount && offset + 18 <= msg.length; i++) {
          const rawName = msg.subarray(offset, offset + 15).toString('ascii').trim();
          const suffix = msg[offset + 15];
          const flags = msg.readUInt16BE(offset + 16);
          const isGroup = (flags & 0x8000) !== 0;
          if (!isGroup && suffix === 0x00 && !computerName && rawName) {
            computerName = rawName;
          }
          offset += 18;
        }

        const evidence: DiscoveryEvidence[] = [];
        if (computerName) {
          evidence.push({ source: 'NBNS', ip, key: 'hostname', value: computerName, observedAt: now });
        }
        if (offset + 6 <= msg.length) {
          const unitMac = Array.from(msg.subarray(offset, offset + 6))
            .map(b => b.toString(16).toUpperCase().padStart(2, '0'))
            .join(':');
          if (unitMac !== '00:00:00:00:00:00') {
            evidence.push({ source: 'NBNS', ip, key: 'unit_id', value: unitMac, observedAt: now });
            if (arpMac) {
              const match = normalizeMac(arpMac) === unitMac ? 'true' : 'mismatch';
              evidence.push({ source: 'NBNS', ip, key: 'mac_match', value: match, observedAt: now });
            }
          }
        }
        finish(evidence);
      } catch {
        finish([]);
      }
    });

    // RFC 1002 NBSTAT request for "*"
    const pkt = Buffer.alloc(50);
    pkt.writeUInt16BE(0x1337, 0); // Transaction ID
    pkt.writeUInt16BE(0x0000, 2); // Flags
    pkt.writeUInt16BE(1, 4); // Questions: 1
    pkt[12] = 32; // Name len
    pkt[13] = 0x43; // 'C'
    pkt[14] = 0x4b; // 'K' (encoded '*')
    for (let i = 15; i < 45; i++) pkt[i] = 0x41; // 'A' (encoded 0x00)
    pkt[45] = 0x00; // Terminator
    pkt.writeUInt16BE(0x0021, 46); // Type: NBSTAT
    pkt.writeUInt16BE(0x0001, 48); // Class: IN

    socket.send(pkt, 137, ip, err => {
      if (err) {
        clearTimeout(timer);
        finish([]);
      }
    });
  });
}

/**
 * Low-noise application/IoT/Camera/Printer port list for EDR-Safe subnet sweeps.
 * Omits lateral-movement & admin ports (445 SMB, 135 MSRPC, 139 NetBIOS, 3389 RDP, 22 SSH, 23 Telnet)
 * that commonly trigger SentinelOne/EDR reconnaissance alerts during multi-host scans.
 */
export const SAFE_TCP_PORTS: Array<{ port: number; service: string }> = [
  { port: 80, service: 'HTTP' },
  { port: 443, service: 'HTTPS' },
  { port: 548, service: 'AFP (Apple File)' },
  { port: 554, service: 'RTSP Video Stream' },
  { port: 631, service: 'IPP Printing' },
  { port: 1400, service: 'UPnP / Sonos' },
  { port: 1883, service: 'MQTT Broker' },
  { port: 5000, service: 'HTTP / AirPlay / DSM' },
  { port: 5001, service: 'HTTPS / DSM Secure' },
  { port: 8000, service: 'HTTP Alt / ONVIF' },
  { port: 8008, service: 'Google Cast' },
  { port: 8080, service: 'HTTP Proxy / API' },
  { port: 8443, service: 'HTTPS Alt' },
  { port: 9000, service: 'Portainer / Media' },
  { port: 9100, service: 'RAW JetDirect' },
];

export const COMMON_TCP_PORTS: Array<{ port: number; service: string }> = [
  { port: 21, service: 'FTP' },
  { port: 22, service: 'SSH' },
  { port: 23, service: 'Telnet' },
  { port: 53, service: 'DNS' },
  { port: 80, service: 'HTTP' },
  { port: 135, service: 'MSRPC' },
  { port: 139, service: 'NetBIOS-SSN' },
  { port: 443, service: 'HTTPS' },
  { port: 445, service: 'SMB / CIFS' },
  { port: 548, service: 'AFP (Apple File)' },
  { port: 554, service: 'RTSP Video Stream' },
  { port: 631, service: 'IPP Printing' },
  { port: 1400, service: 'UPnP / Sonos' },
  { port: 1883, service: 'MQTT Broker' },
  { port: 3306, service: 'MySQL' },
  { port: 3389, service: 'RDP (Remote Desktop)' },
  { port: 5000, service: 'HTTP / AirPlay / DSM' },
  { port: 5001, service: 'HTTPS / DSM Secure' },
  { port: 5555, service: 'ADB / Control' },
  { port: 8000, service: 'HTTP Alt / ONVIF' },
  { port: 8008, service: 'Google Cast' },
  { port: 8080, service: 'HTTP Proxy / API' },
  { port: 8443, service: 'HTTPS Alt' },
  { port: 9000, service: 'Portainer / Media' },
  { port: 9100, service: 'RAW JetDirect' },
];

export async function probeTcpPort(
  ip: string,
  port: number,
  timeoutMs = 350
): Promise<{ open: boolean; latencyMs: number }> {
  const start = Date.now();
  return new Promise(resolve => {
    const socket = new net.Socket();
    let done = false;
    const finish = (open: boolean) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ open, latencyMs: Math.max(1, Date.now() - start) });
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false));
    socket.on('error', () => finish(false));
    socket.connect(port, ip);
  });
}

export async function scanTcpPortsLive(
  ip: string,
  concurrency = PORT_SCAN_CONCURRENCY,
  signal?: AbortSignal,
  options?: { portList?: Array<{ port: number; service: string }>; delayMs?: number }
): Promise<DeviceService[]> {
  const ports = options?.portList ?? COMMON_TCP_PORTS;
  const delayMs = options?.delayMs ?? 0;
  const results: Array<DeviceService | null> = new Array(ports.length).fill(null);
  let cursor = 0;
  const workerCount = Math.min(Math.max(1, concurrency), ports.length);

  const workers = Array.from({ length: workerCount }, async () => {
    while (!signal?.aborted) {
      const idx = cursor++;
      if (idx >= ports.length) break;
      const { port, service } = ports[idx];
      const probe = await probeTcpPort(ip, port, 350);
      results[idx] = {
        port,
        protocol: 'TCP',
        service,
        status: probe.open ? 'Open' : 'Closed',
      };
      if (delayMs > 0 && !signal?.aborted) {
        await new Promise(r => setTimeout(r, delayMs));
      }
    }
  });

  await Promise.all(workers);
  return results.filter((r): r is DeviceService => r !== null && r.status === 'Open');
}

export async function sendWakeOnLanPacket(
  mac: string,
  broadcastIp = '255.255.255.255'
): Promise<{ success: boolean; message: string }> {
  const hexBytes = mac.trim().replaceAll('-', ':').split(':');
  if (hexBytes.length !== 6 || hexBytes.some(b => !/^[0-9a-fA-F]{2}$/.test(b))) {
    throw new Error(`Invalid MAC address: ${mac}`);
  }
  const macBuf = Buffer.from(hexBytes.map(b => Number.parseInt(b, 16)));
  const packet = Buffer.alloc(102);
  packet.fill(0xff, 0, 6);
  for (let i = 0; i < 16; i++) {
    macBuf.copy(packet, 6 + i * 6);
  }

  const target = broadcastIp || '255.255.255.255';
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    socket.bind(() => {
      try {
        socket.setBroadcast(true);
        socket.send(packet, 9, target, err => {
          socket.close();
          if (err) {
            return reject(new Error(`Wake-on-LAN failed: ${err.message}`));
          }
          resolve({
            success: true,
            message: `Magic packet (102 bytes) broadcasted to ${target}:9 for MAC ${mac.toUpperCase()}.`,
          });
        });
      } catch (err) {
        socket.close();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
    socket.on('error', err => {
      try {
        socket.close();
      } catch {
        // ignore
      }
      reject(new Error(`Wake-on-LAN socket error: ${err.message}`));
    });
  });
}

export async function openFolderInOS(dirPath: string): Promise<void> {
  if (process.platform === 'win32') {
    await runCmd('explorer', [dirPath], 2000);
  } else if (process.platform === 'darwin') {
    await runCmd('open', [dirPath], 2000);
  } else {
    await runCmd('xdg-open', [dirPath], 2000);
  }
}

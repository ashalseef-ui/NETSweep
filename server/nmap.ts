import { execFile } from 'node:child_process';
import type { DeviceService } from './types.ts';

export interface NmapCapability {
  available: boolean;
  version?: string;
}

export interface NmapHostResult {
  ip: string;
  mac?: string;
  vendor?: string;
  hostname?: string;
  latencyMs?: number;
  osHint?: string;
  services: DeviceService[];
}

let cachedCapability: { checkedAt: number; cap: NmapCapability } | null = null;
const CAPABILITY_TTL_MS = 60_000;

export async function detectNmapCapability(forceRefresh = false): Promise<NmapCapability> {
  if (!forceRefresh && cachedCapability && Date.now() - cachedCapability.checkedAt < CAPABILITY_TTL_MS) {
    return cachedCapability.cap;
  }
  const cap = await new Promise<NmapCapability>(resolve => {
    execFile('nmap', ['--version'], { timeout: 1500 }, (err, stdout) => {
      if (err || !stdout) {
        resolve({ available: false });
        return;
      }
      const match = stdout.match(/Nmap version\s+([\d.]+)/i);
      resolve({ available: true, version: match ? match[1] : undefined });
    });
  });
  cachedCapability = { checkedAt: Date.now(), cap };
  return cap;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function getAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}="([^"]*)"`);
  const m = tag.match(re);
  return m ? decodeXmlEntities(m[1]) : undefined;
}

export function parseNmapXml(xml: string): NmapHostResult[] {
  const hosts: NmapHostResult[] = [];
  const hostBlocks = xml.match(/<host\b[\s\S]*?<\/host>/g) || [];

  for (const block of hostBlocks) {
    const statusTag = block.match(/<status\b[^>]*>/);
    if (statusTag && getAttr(statusTag[0], 'state') !== 'up') {
      continue;
    }

    let ip = '';
    let mac: string | undefined;
    let vendor: string | undefined;

    const addrTags = block.match(/<address\b[^>]*>/g) || [];
    for (const tag of addrTags) {
      const addrType = getAttr(tag, 'addrtype');
      const addr = getAttr(tag, 'addr');
      if (addrType === 'ipv4' && addr) {
        ip = addr;
      } else if (addrType === 'mac' && addr) {
        mac = addr.toLowerCase();
        vendor = getAttr(tag, 'vendor');
      }
    }
    if (!ip) continue;

    let hostname: string | undefined;
    const hostTag = block.match(/<hostname\b[^>]*>/);
    if (hostTag) {
      hostname = getAttr(hostTag[0], 'name');
    }

    let latencyMs: number | undefined;
    const timesTag = block.match(/<times\b[^>]*>/);
    if (timesTag) {
      const srtt = Number(getAttr(timesTag[0], 'srtt'));
      if (!Number.isNaN(srtt) && srtt > 0) {
        latencyMs = Math.max(1, Math.round(srtt / 1000));
      }
    }

    let osHint: string | undefined;
    const osTag = block.match(/<osmatch\b[^>]*>/);
    if (osTag) {
      osHint = getAttr(osTag[0], 'name');
    }

    const services: DeviceService[] = [];
    const portBlocks = block.match(/<port\b[\s\S]*?<\/port>/g) || [];
    for (const pBlock of portBlocks) {
      const portTag = pBlock.match(/<port\b[^>]*>/);
      const stateTag = pBlock.match(/<state\b[^>]*>/);
      if (!portTag || !stateTag) continue;
      if (getAttr(stateTag[0], 'state') !== 'open') continue;

      const port = Number(getAttr(portTag[0], 'portid'));
      const proto = getAttr(portTag[0], 'protocol') === 'udp' ? 'UDP' : 'TCP';
      if (Number.isNaN(port) || port <= 0) continue;

      const svcTag = pBlock.match(/<service\b[^>]*>/);
      const svcName = svcTag ? getAttr(svcTag[0], 'name') || `tcp-${port}` : `tcp-${port}`;
      const product = svcTag ? getAttr(svcTag[0], 'product') : undefined;
      const version = svcTag ? getAttr(svcTag[0], 'version') : undefined;
      const banner = [product, version].filter(Boolean).join(' ').trim() || undefined;

      services.push({
        port,
        protocol: proto,
        service: svcName,
        status: 'Open',
        banner,
      });
    }

    hosts.push({
      ip,
      mac,
      vendor,
      hostname,
      latencyMs,
      osHint,
      services,
    });
  }

  return hosts;
}

export async function runNmapWorkerScan(
  cidrs: string[],
  mode: 'quick' | 'full',
  signal?: AbortSignal,
  profile: 'edr-safe' | 'balanced' | 'fast' = 'edr-safe'
): Promise<NmapHostResult[] | null> {
  if (signal?.aborted || profile === 'edr-safe') return null;
  const safeCidrs = cidrs.filter(c => /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(c));
  if (safeCidrs.length === 0) return null;

  const args =
    profile === 'balanced'
      ? mode === 'full'
        ? ['-sT', '--top-ports', '15', '-T2', '--max-parallelism', '16', '-oX', '-', ...safeCidrs]
        : ['-sn', '-T2', '--max-parallelism', '16', '-oX', '-', ...safeCidrs]
      : mode === 'full'
      ? ['-sT', '--top-ports', '25', '-sV', '--version-light', '-T4', '--min-parallelism', '64', '-oX', '-', ...safeCidrs]
      : ['-sn', '-T4', '--min-parallelism', '64', '-oX', '-', ...safeCidrs];

  return new Promise(resolve => {
    const child = execFile('nmap', args, { maxBuffer: 8 * 1024 * 1024, timeout: 120_000 }, (err, stdout) => {
      signal?.removeEventListener('abort', onAbort);
      if (err || !stdout || !stdout.includes('<nmaprun')) {
        resolve(null);
        return;
      }
      try {
        resolve(parseNmapXml(stdout));
      } catch {
        resolve(null);
      }
    });

    const onAbort = () => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      resolve(null);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

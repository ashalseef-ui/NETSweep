import net from 'node:net';
import type { NetworkInterfaceItem, SubnetRecord } from './types.ts';
import { intToIp, ipToInt } from './netenv.ts';

export interface ParsedCidr {
  cidr: string;
  networkIp: string;
  broadcastIp: string;
  netmask: string;
  prefix: number;
  totalHosts: number;
}

export function prefixToNetmask(prefix: number): string {
  if (prefix <= 0) return '0.0.0.0';
  if (prefix >= 32) return '255.255.255.255';
  const mask = (~0 << (32 - prefix)) >>> 0;
  return intToIp(mask);
}

export function parseCidr(raw: string): ParsedCidr {
  const trimmed = raw.trim();
  const [ipPart, prefixPart] = trimmed.split('/');
  if (!ipPart || !net.isIPv4(ipPart)) {
    throw new Error(`Invalid IPv4 CIDR address: "${raw}"`);
  }
  const prefix = prefixPart === undefined ? 24 : Number(prefixPart);
  if (!Number.isInteger(prefix) || prefix < 20 || prefix > 32) {
    throw new Error('Subnet prefix must be between /20 (4,094 hosts) and /32.');
  }

  const ipInt = ipToInt(ipPart);
  const maskInt = prefix === 0 ? 0 : prefix === 32 ? 0xffffffff : (~0 << (32 - prefix)) >>> 0;
  const netInt = (ipInt & maskInt) >>> 0;
  const bcastInt = (netInt | (~maskInt >>> 0)) >>> 0;
  const totalHosts = prefix === 32 ? 1 : prefix === 31 ? 2 : Math.max(0, Math.pow(2, 32 - prefix) - 2);

  return {
    cidr: `${intToIp(netInt)}/${prefix}`,
    networkIp: intToIp(netInt),
    broadcastIp: intToIp(bcastInt),
    netmask: intToIp(maskInt),
    prefix,
    totalHosts,
  };
}

export function enumerateCidrTargets(rawCidr: string): string[] {
  const parsed = parseCidr(rawCidr);
  const netInt = ipToInt(parsed.networkIp);
  const bcastInt = ipToInt(parsed.broadcastIp);

  if (parsed.prefix === 32) {
    return [parsed.networkIp];
  }
  if (parsed.prefix === 31) {
    return [intToIp(netInt), intToIp(bcastInt)];
  }

  const targets: string[] = [];
  for (let addr = netInt + 1; addr < bcastInt; addr++) {
    targets.push(intToIp(addr >>> 0));
  }
  return targets;
}

export function ipMatchesCidr(ip: string, rawCidr: string): boolean {
  if (!net.isIPv4(ip)) return false;
  try {
    const parsed = parseCidr(rawCidr);
    const ipInt = ipToInt(ip);
    const netInt = ipToInt(parsed.networkIp);
    const maskInt = ipToInt(parsed.netmask);
    return ((ipInt & maskInt) >>> 0) === netInt;
  } catch {
    return false;
  }
}

export function buildAutoSubnets(interfaces: NetworkInterfaceItem[]): SubnetRecord[] {
  const seen = new Set<string>();
  const list: SubnetRecord[] = [];

  for (const iface of interfaces) {
    if (iface.status !== 'Connected' || !iface.subnet) continue;
    try {
      const parsed = parseCidr(iface.subnet);
      // Skip duplicate subnets across virtual/secondary adapters
      if (seen.has(parsed.cidr)) continue;
      seen.add(parsed.cidr);

      list.push({
        id: `auto-${parsed.cidr.replaceAll('.', '-').replaceAll('/', '_')}`,
        name: iface.isDefault ? `Primary (${iface.name})` : `${iface.type} (${iface.name})`,
        cidr: parsed.cidr,
        gateway: iface.gateway || undefined,
        interfaceName: iface.name,
        description: `Auto-detected on ${iface.adapterName}`,
        source: 'auto',
        scanEnabled: true,
        totalHosts: parsed.totalHosts,
      });
    } catch {
      // If interface prefix is wider than /20 (e.g. /16), derive its local /24 slice safely
      if (net.isIPv4(iface.ip)) {
        const local24 = iface.ip.split('.').slice(0, 3).join('.') + '.0/24';
        if (!seen.has(local24)) {
          seen.add(local24);
          list.push({
            id: `auto-${local24.replaceAll('.', '-').replaceAll('/', '_')}`,
            name: `${iface.name} Local /24`,
            cidr: local24,
            gateway: iface.gateway || undefined,
            interfaceName: iface.name,
            description: `Local /24 slice of ${iface.subnet} on ${iface.adapterName}`,
            source: 'auto',
            scanEnabled: true,
            totalHosts: 254,
          });
        }
      }
    }
  }

  return list;
}

import { CreateSubnetInput, SubnetRecord } from '../types/subnet';

export interface ParsedSubnetCsvRow {
  rowNumber: number;
  input: CreateSubnetInput;
  error?: string;
  duplicateReason?: string;
}

export const DEMO_SUBNET_CSV = [
  'name,cidr,vlanId,gateway,description,scanEnabled',
  '"Corp Workstations",10.20.10.0/24,10,10.20.10.1,"Primary floor office desktops and Wi-Fi",true',
  '"Server Infrastructure",10.20.20.0/24,20,10.20.20.1,"Hypervisors, NAS storage, and internal DNS",true',
  '"VoIP & IP Telephony",10.20.30.0/24,30,10.20.30.1,"Desk phones and SIP PBX trunk",true',
  '"Guest Wi-Fi Isolated",10.20.99.0/24,99,10.20.99.1,"Visitor wireless VLAN (manual scan only)",false',
  '"Management OOB",172.16.5.0/28,5,172.16.5.1,"Switch management & iDRAC/iLO ports",true',
].join('\n');

export function downloadDemoSubnetCsv(): void {
  const blob = new Blob([DEMO_SUBNET_CSV], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'seefscan-subnets-demo.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * RFC-4180 tolerant CSV line splitter supporting quoted fields and escaped quotes ("").
 */
function parseCsvLines(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some(cell => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some(cell => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some(cell => cell.length > 0)) rows.push(row);

  return rows.filter(r => !(r.length > 0 && r[0].startsWith('#')));
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeIpv4Cidr(raw: string): { normalized?: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { error: 'CIDR is required' };
  const [ipPart, prefixPart] = trimmed.split('/');
  if (!ipPart) return { error: `Invalid CIDR "${raw}"` };
  const octets = ipPart.split('.');
  if (octets.length !== 4) return { error: `Invalid IPv4 "${ipPart}"` };
  const nums = octets.map(o => Number(o));
  if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
    return { error: `Invalid IPv4 octet in "${ipPart}"` };
  }
  const prefix = prefixPart === undefined ? 24 : Number(prefixPart);
  if (!Number.isInteger(prefix) || prefix < 20 || prefix > 32) {
    return { error: 'Prefix must be /20 to /32' };
  }

  const ipInt =
    (((nums[0] << 24) | (nums[1] << 16) | (nums[2] << 8) | nums[3]) >>> 0);
  const maskInt = prefix === 32 ? 0xffffffff : (~0 << (32 - prefix)) >>> 0;
  const netInt = (ipInt & maskInt) >>> 0;
  const netIp = [
    (netInt >>> 24) & 255,
    (netInt >>> 16) & 255,
    (netInt >>> 8) & 255,
    netInt & 255,
  ].join('.');

  return { normalized: `${netIp}/${prefix}` };
}

function isValidIpv4(raw: string): boolean {
  const parts = raw.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every(p => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function parseBool(raw: string | undefined, defaultValue = true): boolean {
  if (!raw || !raw.trim()) return defaultValue;
  const v = raw.trim().toLowerCase();
  if (['false', '0', 'no', 'off', 'disabled'].includes(v)) return false;
  if (['true', '1', 'yes', 'on', 'enabled'].includes(v)) return true;
  return defaultValue;
}

export function parseSubnetsCsv(
  csvText: string,
  existingSubnets: SubnetRecord[]
): ParsedSubnetCsvRow[] {
  const matrix = parseCsvLines(csvText);
  if (matrix.length === 0) return [];

  const firstNormalized = matrix[0].map(normalizeHeader);
  const looksLikeHeader = firstNormalized.some(h =>
    ['cidr', 'ipv4cidr', 'subnet', 'network', 'name', 'vlan', 'vlanid', 'gateway'].includes(h)
  );

  let colMap = {
    name: 0,
    cidr: 1,
    vlanId: 2,
    gateway: 3,
    description: 4,
    scanEnabled: 5,
  };

  let dataRows = matrix;
  let startRowNumber = 1;

  if (looksLikeHeader) {
    const findCol = (aliases: string[]) =>
      firstNormalized.findIndex(h => aliases.includes(h));

    colMap = {
      name: findCol(['name', 'subnetname', 'label', 'title']),
      cidr: findCol(['cidr', 'ipv4cidr', 'subnet', 'network', 'prefix', 'range']),
      vlanId: findCol(['vlanid', 'vlan', 'vid', 'tag']),
      gateway: findCol(['gateway', 'gatewayip', 'gw', 'router']),
      description: findCol(['description', 'desc', 'notes', 'note', 'comment']),
      scanEnabled: findCol(['scanenabled', 'scan', 'enabled', 'active']),
    };
    dataRows = matrix.slice(1);
    startRowNumber = 2;
  }

  const existingCidrs = new Set(existingSubnets.map(s => s.cidr));
  const seenCsvCidrs = new Set<string>();

  return dataRows.map((cells, idx) => {
    const rowNumber = startRowNumber + idx;
    const rawName = colMap.name >= 0 ? cells[colMap.name] ?? '' : '';
    const rawCidr = colMap.cidr >= 0 ? cells[colMap.cidr] ?? '' : '';
    const rawVlan = colMap.vlanId >= 0 ? cells[colMap.vlanId] ?? '' : '';
    const rawGateway = colMap.gateway >= 0 ? cells[colMap.gateway] ?? '' : '';
    const rawDesc = colMap.description >= 0 ? cells[colMap.description] ?? '' : '';
    const rawScan = colMap.scanEnabled >= 0 ? cells[colMap.scanEnabled] : undefined;

    const cidrCheck = normalizeIpv4Cidr(rawCidr);
    const normalizedCidr = cidrCheck.normalized || rawCidr.trim();

    let error = cidrCheck.error;
    if (!error && rawGateway.trim() && !isValidIpv4(rawGateway)) {
      error = `Invalid gateway IP "${rawGateway}"`;
    }

    let duplicateReason: string | undefined;
    if (!error && normalizedCidr) {
      if (existingCidrs.has(normalizedCidr)) {
        duplicateReason = `Already configured (${normalizedCidr})`;
      } else if (seenCsvCidrs.has(normalizedCidr)) {
        duplicateReason = `Duplicate in CSV (${normalizedCidr})`;
      } else {
        seenCsvCidrs.add(normalizedCidr);
      }
    }

    return {
      rowNumber,
      input: {
        name: rawName.trim() || normalizedCidr || `Row ${rowNumber}`,
        cidr: normalizedCidr,
        vlanId: rawVlan.trim() || undefined,
        gateway: rawGateway.trim() || undefined,
        description: rawDesc.trim() || undefined,
        scanEnabled: parseBool(rawScan, true),
      },
      error,
      duplicateReason,
    };
  });
}

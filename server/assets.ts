import type { AssetSummary, DeviceAssetInfo, WireDevice } from './types.ts';

function cleanStr(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length > 0 ? t : undefined;
}

export function sanitizeAssetPatch(raw: DeviceAssetInfo | undefined): DeviceAssetInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  const next: DeviceAssetInfo = {};
  const assetTag = cleanStr(raw.assetTag);
  const owner = cleanStr(raw.owner);
  const department = cleanStr(raw.department);
  const location = cleanStr(raw.location);
  const rack = cleanStr(raw.rack);
  const switchPort = cleanStr(raw.switchPort);
  const serialNumber = cleanStr(raw.serialNumber);
  const model = cleanStr(raw.model);
  const purchaseDate = cleanStr(raw.purchaseDate);
  const warrantyExpiry = cleanStr(raw.warrantyExpiry);
  const vlanId = cleanStr(raw.vlanId);

  if (assetTag) next.assetTag = assetTag;
  if (owner) next.owner = owner;
  if (department) next.department = department;
  if (location) next.location = location;
  if (rack) next.rack = rack;
  if (switchPort) next.switchPort = switchPort;
  if (serialNumber) next.serialNumber = serialNumber;
  if (model) next.model = model;
  if (purchaseDate) next.purchaseDate = purchaseDate;
  if (warrantyExpiry) next.warrantyExpiry = warrantyExpiry;
  if (vlanId) next.vlanId = vlanId;

  if (raw.criticality && ['critical', 'high', 'standard', 'low'].includes(raw.criticality)) {
    next.criticality = raw.criticality;
  }
  if (raw.ipAssignment && ['dhcp', 'static', 'reserved'].includes(raw.ipAssignment)) {
    next.ipAssignment = raw.ipAssignment;
  }
  if (raw.auditStatus && ['verified', 'pending', 'flagged'].includes(raw.auditStatus)) {
    next.auditStatus = raw.auditStatus;
  }

  return next;
}

export function computeAssetSummary(devices: WireDevice[]): AssetSummary {
  const now = Date.now();
  const sixtyDaysMs = 60 * 86_400_000;

  let taggedAssets = 0;
  let verifiedAssets = 0;
  let pendingAssets = 0;
  let flaggedAssets = 0;
  let criticalAssets = 0;
  let staticIpAssets = 0;
  let expiringWarranties = 0;
  let expiredWarranties = 0;

  for (const d of devices) {
    const a = d.asset;
    if (a?.assetTag) taggedAssets++;
    if (a?.auditStatus === 'verified') verifiedAssets++;
    else if (a?.auditStatus === 'flagged') flaggedAssets++;
    else pendingAssets++;

    if (a?.criticality === 'critical' || a?.criticality === 'high') criticalAssets++;
    if (a?.ipAssignment === 'static' || a?.ipAssignment === 'reserved') staticIpAssets++;

    if (a?.warrantyExpiry) {
      const ts = Date.parse(a.warrantyExpiry);
      if (!Number.isNaN(ts)) {
        if (ts < now) {
          expiredWarranties++;
        } else if (ts - now <= sixtyDaysMs) {
          expiringWarranties++;
        }
      }
    }
  }

  return {
    totalDevices: devices.length,
    taggedAssets,
    verifiedAssets,
    pendingAssets,
    flaggedAssets,
    criticalAssets,
    staticIpAssets,
    expiringWarranties,
    expiredWarranties,
  };
}

function csvCell(val: string | number | undefined): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function devicesToCsv(devices: WireDevice[]): string {
  const headers = [
    'ID',
    'Name',
    'Alias',
    'Hostname',
    'IP',
    'MAC',
    'Vendor',
    'Type',
    'Status',
    'Trust',
    'Subnet',
    'VLAN',
    'Asset Tag',
    'Owner',
    'Department',
    'Location',
    'Rack',
    'Switch Port',
    'Serial Number',
    'Model',
    'Criticality',
    'IP Assignment',
    'Purchase Date',
    'Warranty Expiry',
    'Audit Status',
    'Notes',
    'First Seen',
    'Last Seen',
  ];

  const rows = devices.map(d => {
    const a = d.asset || {};
    return [
      d.id,
      d.name,
      d.customAlias,
      d.hostname,
      d.ip,
      d.mac,
      d.vendor,
      d.type,
      d.status,
      d.trustStatus,
      d.subnetCidr,
      d.vlanId || a.vlanId,
      a.assetTag,
      a.owner,
      a.department,
      a.location,
      a.rack,
      a.switchPort,
      a.serialNumber,
      a.model,
      a.criticality || 'standard',
      a.ipAssignment || 'dhcp',
      a.purchaseDate,
      a.warrantyExpiry,
      a.auditStatus || 'pending',
      d.notes,
      d.firstSeen,
      d.lastSeen,
    ]
      .map(csvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\r\n');
}

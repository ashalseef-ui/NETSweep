import dgram from 'node:dgram';
import type {
  DiscoveryEvidence,
  SnmpLinkNeighbor,
  SnmpPortMapping,
  SnmpTargetRecord,
  WireDevice,
} from './types.ts';

export const SNMP_TIMEOUT_MS = 900;
export const SNMP_MAX_WALK_VARS = 512;

export interface SnmpVarBind {
  oid: string;
  tag: number;
  raw: Buffer;
  stringValue: string;
  numberValue?: number;
}

// --- Pure ASN.1 / BER Codec (exported for testing/verification) ---

function encodeLength(len: number): Buffer {
  if (len < 128) return Buffer.from([len]);
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function wrapTlv(tag: number, value: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), encodeLength(value.length), value]);
}

export function encodeInteger(num: number): Buffer {
  if (num === 0) return wrapTlv(0x02, Buffer.from([0]));
  const bytes: number[] = [];
  let n = num;
  if (n > 0) {
    while (n > 0) {
      bytes.unshift(n & 0xff);
      n >>= 8;
    }
    if (bytes[0] & 0x80) bytes.unshift(0x00);
  } else {
    // handle negative ints if needed
    let val = n;
    do {
      bytes.unshift(val & 0xff);
      val >>= 8;
    } while (val !== -1 && (bytes[0] & 0x80) === 0);
  }
  return wrapTlv(0x02, Buffer.from(bytes));
}

export function encodeOctetString(str: string): Buffer {
  return wrapTlv(0x04, Buffer.from(str, 'utf8'));
}

export function encodeOid(oid: string): Buffer {
  const parts = oid
    .split('.')
    .filter(Boolean)
    .map(n => Number(n));
  if (parts.length < 2) {
    throw new Error(`Invalid OID: ${oid}`);
  }
  const out: number[] = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let val = parts[i];
    if (val < 128) {
      out.push(val);
    } else {
      const sub: number[] = [];
      sub.unshift(val & 0x7f);
      val >>= 7;
      while (val > 0) {
        sub.unshift((val & 0x7f) | 0x80);
        val >>= 7;
      }
      out.push(...sub);
    }
  }
  return wrapTlv(0x06, Buffer.from(out));
}

export function buildSnmpRequest(options: {
  version: 0 | 1; // 0 = SNMPv1, 1 = SNMPv2c
  community: string;
  pduTag: 0xa0 | 0xa1 | 0xa5; // GetRequest | GetNextRequest | GetBulkRequest
  requestId: number;
  oids: string[];
  maxRepetitions?: number;
}): Buffer {
  const varBinds = Buffer.concat(
    options.oids.map(oid => wrapTlv(0x30, Buffer.concat([encodeOid(oid), Buffer.from([0x05, 0x00])])))
  );
  const varBindList = wrapTlv(0x30, varBinds);

  const errOrNonRepeaters = encodeInteger(0);
  const errIdxOrMaxReps = encodeInteger(
    options.pduTag === 0xa5 ? options.maxRepetitions ?? 15 : 0
  );

  const pduBody = Buffer.concat([
    encodeInteger(options.requestId),
    errOrNonRepeaters,
    errIdxOrMaxReps,
    varBindList,
  ]);
  const pdu = wrapTlv(options.pduTag, pduBody);

  const message = wrapTlv(
    0x30,
    Buffer.concat([encodeInteger(options.version), encodeOctetString(options.community), pdu])
  );
  return message;
}

interface TlvNode {
  tag: number;
  value: Buffer;
  nextOffset: number;
}

function readTlv(buf: Buffer, offset: number): TlvNode | null {
  if (offset >= buf.length) return null;
  const tag = buf[offset];
  if (offset + 1 >= buf.length) return null;
  const lenByte = buf[offset + 1];
  let len = 0;
  let valueStart = offset + 2;

  if ((lenByte & 0x80) === 0) {
    len = lenByte;
  } else {
    const numBytes = lenByte & 0x7f;
    if (numBytes === 0 || valueStart + numBytes > buf.length) return null;
    for (let i = 0; i < numBytes; i++) {
      len = (len << 8) | buf[valueStart + i];
    }
    valueStart += numBytes;
  }

  if (valueStart + len > buf.length) return null;
  return {
    tag,
    value: buf.subarray(valueStart, valueStart + len),
    nextOffset: valueStart + len,
  };
}

function decodeOid(buf: Buffer): string {
  if (buf.length === 0) return '';
  const first = buf[0];
  const parts: number[] = [Math.floor(first / 40), first % 40];
  let acc = 0;
  for (let i = 1; i < buf.length; i++) {
    const b = buf[i];
    acc = (acc << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) {
      parts.push(acc);
      acc = 0;
    }
  }
  return parts.join('.');
}

function decodeInt(buf: Buffer): number {
  if (buf.length === 0) return 0;
  let val = (buf[0] & 0x80) !== 0 ? -1 : 0;
  for (let i = 0; i < buf.length; i++) {
    val = (val << 8) | buf[i];
  }
  return val;
}

function decodeUint(buf: Buffer): number {
  let val = 0;
  for (let i = 0; i < buf.length; i++) {
    val = val * 256 + buf[i];
  }
  return val;
}

function cleanOctetsToString(buf: Buffer): string {
  // Check if looks like readable ASCII/UTF-8 text
  let printable = 0;
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if ((c >= 0x20 && c <= 0x7e) || c === 0x09 || c === 0x0a || c === 0x0d) {
      printable++;
    }
  }
  if (buf.length > 0 && printable / buf.length >= 0.85) {
    return buf
      .toString('utf8')
      .replace(/[\x00-\x1f\x7f]+/g, ' ')
      .trim();
  }
  return Array.from(buf)
    .map(b => b.toString(16).padStart(2, '0'))
    .join(':');
}

export function parseSnmpResponse(buf: Buffer): {
  requestId: number;
  errorStatus: number;
  varBinds: SnmpVarBind[];
} | null {
  const msg = readTlv(buf, 0);
  if (!msg || msg.tag !== 0x30) return null;

  const verNode = readTlv(msg.value, 0);
  if (!verNode) return null;
  const commNode = readTlv(msg.value, verNode.nextOffset);
  if (!commNode) return null;
  const pduNode = readTlv(msg.value, commNode.nextOffset);
  if (!pduNode || pduNode.tag !== 0xa2) return null; // GetResponse-PDU

  const reqNode = readTlv(pduNode.value, 0);
  if (!reqNode) return null;
  const errNode = readTlv(pduNode.value, reqNode.nextOffset);
  if (!errNode) return null;
  const errIdxNode = readTlv(pduNode.value, errNode.nextOffset);
  if (!errIdxNode) return null;
  const vbListNode = readTlv(pduNode.value, errIdxNode.nextOffset);
  if (!vbListNode || vbListNode.tag !== 0x30) return null;

  const varBinds: SnmpVarBind[] = [];
  let cursor = 0;
  while (cursor < vbListNode.value.length) {
    const vbNode = readTlv(vbListNode.value, cursor);
    if (!vbNode) break;
    cursor = vbNode.nextOffset;
    if (vbNode.tag !== 0x30) continue;

    const oidNode = readTlv(vbNode.value, 0);
    if (!oidNode || oidNode.tag !== 0x06) continue;
    const valNode = readTlv(vbNode.value, oidNode.nextOffset);
    if (!valNode) continue;

    const oid = decodeOid(oidNode.value);
    let numberValue: number | undefined;
    let stringValue = '';

    if (valNode.tag === 0x02) {
      numberValue = decodeInt(valNode.value);
      stringValue = String(numberValue);
    } else if (valNode.tag === 0x41 || valNode.tag === 0x42 || valNode.tag === 0x43 || valNode.tag === 0x46) {
      numberValue = decodeUint(valNode.value);
      stringValue = String(numberValue);
    } else if (valNode.tag === 0x04) {
      stringValue = cleanOctetsToString(valNode.value);
    } else if (valNode.tag === 0x06) {
      stringValue = decodeOid(valNode.value);
    } else if (valNode.tag === 0x40 && valNode.value.length === 4) {
      stringValue = `${valNode.value[0]}.${valNode.value[1]}.${valNode.value[2]}.${valNode.value[3]}`;
    } else if (valNode.tag === 0x80 || valNode.tag === 0x81 || valNode.tag === 0x82) {
      stringValue = '';
    }

    varBinds.push({
      oid,
      tag: valNode.tag,
      raw: valNode.value,
      stringValue,
      numberValue,
    });
  }

  return {
    requestId: decodeInt(reqNode.value),
    errorStatus: decodeInt(errNode.value),
    varBinds,
  };
}

let nextReqCounter = 1000;

function sendSnmpPdu(
  ip: string,
  port: number,
  community: string,
  version: 0 | 1,
  pduTag: 0xa0 | 0xa1 | 0xa5,
  oids: string[],
  timeoutMs = SNMP_TIMEOUT_MS
): Promise<SnmpVarBind[]> {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket('udp4');
    const requestId = (nextReqCounter = (nextReqCounter + 1) % 0x7fffffff || 1001);
    let settled = false;

    const finish = (err: Error | null, vbs: SnmpVarBind[] = []) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        sock.close();
      } catch {
        // ignore
      }
      if (err) reject(err);
      else resolve(vbs);
    };

    const timer = setTimeout(() => finish(new Error('SNMP request timeout')), timeoutMs);
    sock.on('error', err => finish(err));

    sock.on('message', msg => {
      const parsed = parseSnmpResponse(msg);
      if (!parsed || parsed.requestId !== requestId) return;
      if (parsed.errorStatus !== 0) {
        finish(null, []);
        return;
      }
      finish(null, parsed.varBinds);
    });

    try {
      const pkt = buildSnmpRequest({
        version,
        community,
        pduTag,
        requestId,
        oids,
      });
      sock.send(pkt, port, ip, err => {
        if (err) finish(err);
      });
    } catch (err) {
      finish(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

function compareOids(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? -1;
    const vb = pb[i] ?? -1;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export async function snmpGet(
  ip: string,
  port: number,
  community: string,
  oids: string[],
  timeoutMs = SNMP_TIMEOUT_MS
): Promise<SnmpVarBind[]> {
  try {
    return await sendSnmpPdu(ip, port, community, 1, 0xa0, oids, timeoutMs);
  } catch {
    try {
      return await sendSnmpPdu(ip, port, community, 0, 0xa0, oids, timeoutMs);
    } catch {
      return [];
    }
  }
}

export async function snmpWalk(
  ip: string,
  port: number,
  community: string,
  rootOid: string,
  timeoutMs = SNMP_TIMEOUT_MS,
  maxVars = SNMP_MAX_WALK_VARS
): Promise<SnmpVarBind[]> {
  const results: SnmpVarBind[] = [];
  const prefix = `${rootOid}.`;
  let currentOid = rootOid;
  let version: 0 | 1 = 1; // Prefer v2c GETBULK, fallback to v1 GETNEXT if needed

  while (results.length < maxVars) {
    let vbs: SnmpVarBind[] = [];
    try {
      vbs = await sendSnmpPdu(
        ip,
        port,
        community,
        version,
        version === 1 ? 0xa5 : 0xa1,
        [currentOid],
        timeoutMs
      );
    } catch {
      if (version === 1 && results.length === 0) {
        version = 0;
        continue;
      }
      break;
    }

    if (vbs.length === 0) break;

    let progressed = false;
    for (const vb of vbs) {
      if (vb.tag === 0x80 || vb.tag === 0x81 || vb.tag === 0x82) {
        return results;
      }
      if (!vb.oid.startsWith(prefix)) {
        return results;
      }
      if (compareOids(vb.oid, currentOid) <= 0) {
        return results;
      }
      results.push(vb);
      currentOid = vb.oid;
      progressed = true;
      if (results.length >= maxVars) break;
    }

    if (!progressed) break;
  }

  return results;
}

// --- MIB OIDs ---
const OID_SYS_DESCR = '1.3.6.1.2.1.1.1.0';
const OID_SYS_OBJECT_ID = '1.3.6.1.2.1.1.2.0';
const OID_SYS_NAME = '1.3.6.1.2.1.1.5.0';
const OID_HR_DEVICE_DESCR = '1.3.6.1.2.1.25.3.2.1.3.1';
const OID_PRT_SERIAL = '1.3.6.1.2.1.43.5.1.1.17.1';
const OID_ENT_SERIAL = '1.3.6.1.2.1.47.1.1.1.1.11.1';
const OID_ENT_MFG = '1.3.6.1.2.1.47.1.1.1.1.12.1';
const OID_ENT_MODEL = '1.3.6.1.2.1.47.1.1.1.1.13.1';
const OID_IF_DESCR = '1.3.6.1.2.1.2.2.1.2';
const OID_IF_NAME = '1.3.6.1.2.1.31.1.1.1.1';
const OID_BRIDGE_BASE_IF = '1.3.6.1.2.1.17.1.4.1.2';
const OID_BRIDGE_FDB_PORT = '1.3.6.1.2.1.17.4.3.1.2';
const OID_QBRIDGE_FDB_PORT = '1.3.6.1.2.1.17.7.1.2.2.1.2';
const OID_LLDP_LOC_PORT_ID = '1.0.8802.1.1.2.1.3.7.1.3';
const OID_LLDP_LOC_PORT_DESC = '1.0.8802.1.1.2.1.3.7.1.4';
const OID_LLDP_REM_PORT_ID = '1.0.8802.1.1.2.1.4.1.1.7';
const OID_LLDP_REM_PORT_DESC = '1.0.8802.1.1.2.1.4.1.1.8';
const OID_LLDP_REM_SYS_NAME = '1.0.8802.1.1.2.1.4.1.1.9';
const OID_LLDP_REM_SYS_DESC = '1.0.8802.1.1.2.1.4.1.1.10';
const OID_CDP_DEV_ID = '1.3.6.1.4.1.9.9.23.1.2.1.1.6';
const OID_CDP_DEV_PORT = '1.3.6.1.4.1.9.9.23.1.2.1.1.7';
const OID_CDP_PLATFORM = '1.3.6.1.4.1.9.9.23.1.2.1.1.8';

function parseSuffixParts(oid: string, baseOid: string): number[] {
  if (!oid.startsWith(`${baseOid}.`)) return [];
  return oid
    .slice(baseOid.length + 1)
    .split('.')
    .map(Number)
    .filter(n => !Number.isNaN(n));
}

function macFromOctets(nums: number[]): string {
  return nums.map(n => (n & 0xff).toString(16).padStart(2, '0')).join(':');
}

export async function pollSingleSnmpSwitch(
  target: SnmpTargetRecord,
  devices: WireDevice[]
): Promise<{
  updatedTarget: SnmpTargetRecord;
  portMappings: SnmpPortMapping[];
  linkNeighbors: SnmpLinkNeighbor[];
  reachable: boolean;
}> {
  const polledAt = new Date().toISOString();
  const sysVars = await snmpGet(target.ip, target.port, target.community, [OID_SYS_DESCR, OID_SYS_NAME]);

  if (sysVars.length === 0) {
    return {
      updatedTarget: { ...target, lastPolledAt: polledAt },
      portMappings: [],
      linkNeighbors: [],
      reachable: false,
    };
  }

  const sysDescr = sysVars.find(v => v.oid === OID_SYS_DESCR)?.stringValue || target.sysDescr;
  const sysName = sysVars.find(v => v.oid === OID_SYS_NAME)?.stringValue || target.sysName;
  const switchLabel = sysName || target.name || target.ip;

  // Walk interfaces + bridge forwarding tables + LLDP + CDP sequentially/bounded
  const [
    ifDescrVars,
    ifNameVars,
    basePortVars,
    dot1dFdbVars,
    dot1qFdbVars,
    lldpLocIdVars,
    lldpLocDescVars,
    lldpRemPortIdVars,
    lldpRemPortDescVars,
    lldpRemSysNameVars,
    lldpRemSysDescVars,
    cdpDevIdVars,
    cdpDevPortVars,
    cdpPlatformVars,
  ] = await Promise.all([
    snmpWalk(target.ip, target.port, target.community, OID_IF_DESCR),
    snmpWalk(target.ip, target.port, target.community, OID_IF_NAME),
    snmpWalk(target.ip, target.port, target.community, OID_BRIDGE_BASE_IF),
    snmpWalk(target.ip, target.port, target.community, OID_BRIDGE_FDB_PORT),
    snmpWalk(target.ip, target.port, target.community, OID_QBRIDGE_FDB_PORT),
    snmpWalk(target.ip, target.port, target.community, OID_LLDP_LOC_PORT_ID),
    snmpWalk(target.ip, target.port, target.community, OID_LLDP_LOC_PORT_DESC),
    snmpWalk(target.ip, target.port, target.community, OID_LLDP_REM_PORT_ID),
    snmpWalk(target.ip, target.port, target.community, OID_LLDP_REM_PORT_DESC),
    snmpWalk(target.ip, target.port, target.community, OID_LLDP_REM_SYS_NAME),
    snmpWalk(target.ip, target.port, target.community, OID_LLDP_REM_SYS_DESC),
    snmpWalk(target.ip, target.port, target.community, OID_CDP_DEV_ID),
    snmpWalk(target.ip, target.port, target.community, OID_CDP_DEV_PORT),
    snmpWalk(target.ip, target.port, target.community, OID_CDP_PLATFORM),
  ]);

  const ifNames = new Map<number, string>();
  for (const v of ifDescrVars) {
    const idx = parseSuffixParts(v.oid, OID_IF_DESCR)[0];
    if (idx !== undefined && v.stringValue) ifNames.set(idx, v.stringValue);
  }
  for (const v of ifNameVars) {
    const idx = parseSuffixParts(v.oid, OID_IF_NAME)[0];
    if (idx !== undefined && v.stringValue) ifNames.set(idx, v.stringValue);
  }

  const bridgePortToIfIndex = new Map<number, number>();
  for (const v of basePortVars) {
    const bridgePort = parseSuffixParts(v.oid, OID_BRIDGE_BASE_IF)[0];
    if (bridgePort !== undefined && v.numberValue !== undefined) {
      bridgePortToIfIndex.set(bridgePort, v.numberValue);
    }
  }

  const deviceByMac = new Map<string, WireDevice>();
  for (const d of devices) {
    if (d.mac && d.mac !== '—' && d.mac !== '00:00:00:00:00:00') {
      deviceByMac.set(d.mac.trim().toLowerCase().replace(/-/g, ':'), d);
    }
  }

  const portMappingsMap = new Map<string, SnmpPortMapping>();

  // Q-BRIDGE (VLAN-aware MAC forwarding table) first
  for (const v of dot1qFdbVars) {
    const parts = parseSuffixParts(v.oid, OID_QBRIDGE_FDB_PORT);
    if (parts.length >= 7 && v.numberValue !== undefined && v.numberValue > 0) {
      const vlanId = String(parts[0]);
      const mac = macFromOctets(parts.slice(1, 7));
      const ifIndex = bridgePortToIfIndex.get(v.numberValue) ?? v.numberValue;
      const portName = ifNames.get(ifIndex) || `Port ${ifIndex}`;
      const dev = deviceByMac.get(mac);
      portMappingsMap.set(mac, {
        switchIp: target.ip,
        switchName: switchLabel,
        mac,
        ifIndex,
        portName,
        vlanId,
        deviceId: dev?.id,
        deviceIp: dev?.ip,
        deviceName: dev ? dev.customAlias || dev.name : undefined,
      });
    }
  }

  // Standard BRIDGE-MIB fallback / additions
  for (const v of dot1dFdbVars) {
    const parts = parseSuffixParts(v.oid, OID_BRIDGE_FDB_PORT);
    if (parts.length >= 6 && v.numberValue !== undefined && v.numberValue > 0) {
      const mac = macFromOctets(parts.slice(0, 6));
      if (portMappingsMap.has(mac)) continue;
      const ifIndex = bridgePortToIfIndex.get(v.numberValue) ?? v.numberValue;
      const portName = ifNames.get(ifIndex) || `Port ${ifIndex}`;
      const dev = deviceByMac.get(mac);
      portMappingsMap.set(mac, {
        switchIp: target.ip,
        switchName: switchLabel,
        mac,
        ifIndex,
        portName,
        deviceId: dev?.id,
        deviceIp: dev?.ip,
        deviceName: dev ? dev.customAlias || dev.name : undefined,
      });
    }
  }

  const linkNeighbors: SnmpLinkNeighbor[] = [];

  // LLDP Local Port map
  const lldpLocPortNames = new Map<number, string>();
  for (const v of lldpLocDescVars) {
    const idx = parseSuffixParts(v.oid, OID_LLDP_LOC_PORT_DESC)[0];
    if (idx !== undefined && v.stringValue) lldpLocPortNames.set(idx, v.stringValue);
  }
  for (const v of lldpLocIdVars) {
    const idx = parseSuffixParts(v.oid, OID_LLDP_LOC_PORT_ID)[0];
    if (idx !== undefined && v.stringValue && !lldpLocPortNames.has(idx)) {
      lldpLocPortNames.set(idx, v.stringValue);
    }
  }

  // LLDP Remote entries keyed by "<timeMark>.<localPort>.<remIndex>"
  const lldpRemote = new Map<
    string,
    { localPortNum: number; remoteDevice?: string; remotePort?: string; remotePlatform?: string }
  >();
  const ensureLldp = (suffixKey: string, localPortNum: number) => {
    let entry = lldpRemote.get(suffixKey);
    if (!entry) {
      entry = { localPortNum };
      lldpRemote.set(suffixKey, entry);
    }
    return entry;
  };

  for (const v of lldpRemSysNameVars) {
    const parts = parseSuffixParts(v.oid, OID_LLDP_REM_SYS_NAME);
    if (parts.length >= 3) {
      ensureLldp(parts.join('.'), parts[1]).remoteDevice = v.stringValue;
    }
  }
  for (const v of lldpRemPortIdVars) {
    const parts = parseSuffixParts(v.oid, OID_LLDP_REM_PORT_ID);
    if (parts.length >= 3) {
      const e = ensureLldp(parts.join('.'), parts[1]);
      if (!e.remotePort) e.remotePort = v.stringValue;
    }
  }
  for (const v of lldpRemPortDescVars) {
    const parts = parseSuffixParts(v.oid, OID_LLDP_REM_PORT_DESC);
    if (parts.length >= 3 && v.stringValue) {
      ensureLldp(parts.join('.'), parts[1]).remotePort = v.stringValue;
    }
  }
  for (const v of lldpRemSysDescVars) {
    const parts = parseSuffixParts(v.oid, OID_LLDP_REM_SYS_DESC);
    if (parts.length >= 3 && v.stringValue) {
      ensureLldp(parts.join('.'), parts[1]).remotePlatform = v.stringValue.slice(0, 80);
    }
  }

  for (const entry of lldpRemote.values()) {
    if (!entry.remoteDevice && !entry.remotePort) continue;
    linkNeighbors.push({
      switchIp: target.ip,
      switchName: switchLabel,
      localPort:
        lldpLocPortNames.get(entry.localPortNum) ||
        ifNames.get(entry.localPortNum) ||
        `Port ${entry.localPortNum}`,
      remoteDevice: entry.remoteDevice || 'Unknown Neighbor',
      remotePort: entry.remotePort || '—',
      remotePlatform: entry.remotePlatform,
      protocol: 'LLDP',
    });
  }

  // CDP Remote entries keyed by "<ifIndex>.<devIndex>"
  const cdpRemote = new Map<
    string,
    { ifIndex: number; remoteDevice?: string; remotePort?: string; remotePlatform?: string }
  >();
  const ensureCdp = (suffixKey: string, ifIndex: number) => {
    let entry = cdpRemote.get(suffixKey);
    if (!entry) {
      entry = { ifIndex };
      cdpRemote.set(suffixKey, entry);
    }
    return entry;
  };

  for (const v of cdpDevIdVars) {
    const parts = parseSuffixParts(v.oid, OID_CDP_DEV_ID);
    if (parts.length >= 2) {
      ensureCdp(parts.join('.'), parts[0]).remoteDevice = v.stringValue;
    }
  }
  for (const v of cdpDevPortVars) {
    const parts = parseSuffixParts(v.oid, OID_CDP_DEV_PORT);
    if (parts.length >= 2) {
      ensureCdp(parts.join('.'), parts[0]).remotePort = v.stringValue;
    }
  }
  for (const v of cdpPlatformVars) {
    const parts = parseSuffixParts(v.oid, OID_CDP_PLATFORM);
    if (parts.length >= 2) {
      ensureCdp(parts.join('.'), parts[0]).remotePlatform = v.stringValue;
    }
  }

  for (const entry of cdpRemote.values()) {
    if (!entry.remoteDevice && !entry.remotePort) continue;
    linkNeighbors.push({
      switchIp: target.ip,
      switchName: switchLabel,
      localPort: ifNames.get(entry.ifIndex) || `Port ${entry.ifIndex}`,
      remoteDevice: entry.remoteDevice || 'Unknown Cisco/CDP Peer',
      remotePort: entry.remotePort || '—',
      remotePlatform: entry.remotePlatform,
      protocol: 'CDP',
    });
  }

  return {
    updatedTarget: {
      ...target,
      lastPolledAt: polledAt,
      sysName: sysName || target.sysName,
      sysDescr: sysDescr || target.sysDescr,
    },
    portMappings: Array.from(portMappingsMap.values()),
    linkNeighbors,
    reachable: true,
  };
}

export async function pollSnmpSwitches(
  targets: SnmpTargetRecord[],
  devices: WireDevice[]
): Promise<{
  updatedTargets: SnmpTargetRecord[];
  portMappings: SnmpPortMapping[];
  linkNeighbors: SnmpLinkNeighbor[];
  reachableCount: number;
  polledAt: string;
}> {
  const enabledTargets = targets.filter(t => t.enabled);
  const results = await Promise.all(
    enabledTargets.map(target => pollSingleSnmpSwitch(target, devices))
  );

  const updatedTargets: SnmpTargetRecord[] = [];
  const portMappings: SnmpPortMapping[] = [];
  const linkNeighbors: SnmpLinkNeighbor[] = [];
  let reachableCount = 0;

  for (const res of results) {
    updatedTargets.push(res.updatedTarget);
    if (res.reachable) reachableCount++;
    portMappings.push(...res.portMappings);
    linkNeighbors.push(...res.linkNeighbors);
  }

  return {
    updatedTargets,
    portMappings,
    linkNeighbors,
    reachableCount,
    polledAt: new Date().toISOString(),
  };
}

const ENTERPRISE_PEN_VENDOR: Record<string, string> = {
  '9': 'Cisco Systems, Inc.',
  '11': 'HP Inc. / HPE',
  '318': 'APC / Schneider Electric',
  '2011': 'Huawei Technologies',
  '2636': 'Juniper Networks',
  '4526': 'Netgear Inc.',
  '6574': 'Synology Inc.',
  '11863': 'TP-Link Technologies',
  '12356': 'Fortinet, Inc.',
  '14823': 'Aruba Networks (HPE)',
  '14988': 'MikroTik',
  '24681': 'QNAP Systems, Inc.',
  '25506': 'H3C / HPE',
  '41112': 'Ubiquiti Inc.',
  '4413': 'Ubiquiti / Broadcom',
};

export async function probeSnmpDeviceDetails(
  ip: string,
  community = 'public',
  timeoutMs = 450
): Promise<{
  make?: string;
  model?: string;
  modelNumber?: string;
  serialNumber?: string;
  firmware?: string;
  sysName?: string;
  evidence: DiscoveryEvidence[];
} | null> {
  const vars = await snmpGet(
    ip,
    161,
    community,
    [
      OID_SYS_DESCR,
      OID_SYS_OBJECT_ID,
      OID_SYS_NAME,
      OID_HR_DEVICE_DESCR,
      OID_PRT_SERIAL,
      OID_ENT_SERIAL,
      OID_ENT_MFG,
      OID_ENT_MODEL,
    ],
    timeoutMs
  );

  if (vars.length === 0) return null;
  const now = new Date().toISOString();
  const findVal = (oid: string) => {
    const vb = vars.find(v => v.oid === oid);
    if (!vb || vb.tag === 0x80 || vb.tag === 0x81 || vb.tag === 0x82) return undefined;
    const s = vb.stringValue?.trim();
    return s && s.length > 0 ? s : undefined;
  };

  const sysDescr = findVal(OID_SYS_DESCR);
  const sysObjId = findVal(OID_SYS_OBJECT_ID);
  const sysName = findVal(OID_SYS_NAME);
  const hrDescr = findVal(OID_HR_DEVICE_DESCR);
  const prtSerial = findVal(OID_PRT_SERIAL);
  const entSerial = findVal(OID_ENT_SERIAL);
  const entMfg = findVal(OID_ENT_MFG);
  const entModel = findVal(OID_ENT_MODEL);

  let penVendor: string | undefined;
  if (sysObjId) {
    const penMatch = sysObjId.match(/^1\.3\.6\.1\.4\.1\.(\d+)/);
    if (penMatch) penVendor = ENTERPRISE_PEN_VENDOR[penMatch[1]];
  }

  let descrModel: string | undefined;
  let descrMake = penVendor;
  if (sysDescr) {
    if (/mikrotik|routeros/i.test(sysDescr)) {
      descrMake = descrMake || 'MikroTik';
      descrModel = sysDescr.replace(/^RouterOS\s+/i, '').slice(0, 80);
    } else if (/cisco/i.test(sysDescr)) {
      descrMake = descrMake || 'Cisco Systems, Inc.';
    } else if (/ubiquiti|unifi|edgeos/i.test(sysDescr)) {
      descrMake = descrMake || 'Ubiquiti Inc.';
    } else if (/synology/i.test(sysDescr)) {
      descrMake = descrMake || 'Synology Inc.';
    } else if (/hp\b|hewlett/i.test(sysDescr)) {
      descrMake = descrMake || 'HP Inc.';
    } else if (/brother/i.test(sysDescr)) {
      descrMake = descrMake || 'Brother Industries, Ltd.';
    } else if (/epson/i.test(sysDescr)) {
      descrMake = descrMake || 'Seiko Epson Corporation';
    } else if (/apc/i.test(sysDescr)) {
      descrMake = descrMake || 'APC / Schneider Electric';
    }
  }

  const make = entMfg || descrMake;
  const model = entModel || hrDescr || descrModel;
  const serialNumber = entSerial || prtSerial;
  const firmware = sysDescr ? sysDescr.slice(0, 120) : undefined;

  const evidence: DiscoveryEvidence[] = [];
  if (sysDescr) evidence.push({ source: 'SNMP', ip, key: 'sysDescr', value: sysDescr.slice(0, 120), observedAt: now });
  if (make) evidence.push({ source: 'SNMP', ip, key: 'snmp_make', value: make, observedAt: now });
  if (model) evidence.push({ source: 'SNMP', ip, key: 'snmp_model', value: model, observedAt: now });
  if (serialNumber) evidence.push({ source: 'SNMP', ip, key: 'snmp_serial', value: serialNumber, observedAt: now });

  return { make, model, serialNumber, firmware, sysName, evidence };
}


import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import type {
  AuthInspectProtocol,
  AuthInspectRequest,
  DiscoveryEvidence,
  HardwareDetails,
  InstalledSoftwareItem,
  StorageVolumeInfo,
  WireDevice,
} from './types.ts';

export interface AuthenticatedInspectPayload {
  protocolUsed: string;
  os?: string;
  vendor?: string;
  hardware: HardwareDetails;
  installedSoftware: InstalledSoftwareItem[];
  evidence: DiscoveryEvidence[];
  message: string;
}

function cleanXmlTag(xml: string, tag: string): string | undefined {
  const m = xml.match(new RegExp(`<([^>]*:)?${tag}[^>]*>([\\s\\S]*?)</([^>]*:)?${tag}>`, 'i'));
  if (!m) return undefined;
  const val = m[2]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .trim();
  return val || undefined;
}

function parseDigestChallenge(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  const cleaned = header.replace(/^Digest\s+/i, '');
  const re = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|([^\s,]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned)) !== null) {
    out[m[1].toLowerCase()] = (m[2] ?? m[3] ?? '').trim();
  }
  return out;
}

function buildDigestHeader(
  method: string,
  uri: string,
  username: string,
  password: string,
  challenge: Record<string, string>
): string {
  const realm = challenge.realm || '';
  const nonce = challenge.nonce || '';
  const qopRaw = challenge.qop || '';
  const qop = qopRaw.split(',').map(s => s.trim()).find(q => q === 'auth') || '';
  const algo = (challenge.algorithm || 'MD5').toUpperCase();
  const hashFn = algo.startsWith('SHA-256') ? 'sha256' : 'md5';
  const h = (s: string) => crypto.createHash(hashFn).update(s).digest('hex');

  const ha1 = h(`${username}:${realm}:${password}`);
  const ha2 = h(`${method}:${uri}`);
  const nc = '00000001';
  const cnonce = crypto.randomBytes(8).toString('hex');

  const response = qop
    ? h(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : h(`${ha1}:${nonce}:${ha2}`);

  const parts = [
    `username="${username}"`,
    `realm="${realm}"`,
    `nonce="${nonce}"`,
    `uri="${uri}"`,
    `response="${response}"`,
  ];
  if (challenge.opaque) parts.push(`opaque="${challenge.opaque}"`);
  if (challenge.algorithm) parts.push(`algorithm=${challenge.algorithm}`);
  if (qop) {
    parts.push(`qop=${qop}`, `nc=${nc}`, `cnonce="${cnonce}"`);
  }
  return `Digest ${parts.join(', ')}`;
}

function httpRequestRaw(options: {
  ip: string;
  port: number;
  useTls: boolean;
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const mod = options.useTls ? https : http;
    const req = mod.request(
      {
        hostname: options.ip,
        port: options.port,
        path: options.path,
        method: options.method,
        headers: options.headers,
        timeout: options.timeoutMs ?? 4000,
        rejectUnauthorized: false,
      } as https.RequestOptions,
      res => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', chunk => {
          if (data.length < 262144) data += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode || 0, headers: res.headers, body: data });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function httpRequestWithAuth(options: {
  ip: string;
  port: number;
  useTls: boolean;
  method: string;
  path: string;
  username: string;
  password: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}): Promise<{ status: number; body: string }> {
  const baseHeaders: Record<string, string> = {
    'User-Agent': 'SeefScan/0.2',
    ...(options.headers || {}),
  };
  if (options.body) {
    baseHeaders['Content-Length'] = String(Buffer.byteLength(options.body));
  }

  const first = await httpRequestRaw({ ...options, headers: baseHeaders });
  if (first.status !== 401) {
    return { status: first.status, body: first.body };
  }

  const wwwAuth = String(first.headers['www-authenticate'] || '');
  let authHeader: string;
  if (/^digest\s+/i.test(wwwAuth)) {
    const challenge = parseDigestChallenge(wwwAuth);
    authHeader = buildDigestHeader(options.method, options.path, options.username, options.password, challenge);
  } else {
    const token = Buffer.from(`${options.username}:${options.password}`, 'utf8').toString('base64');
    authHeader = `Basic ${token}`;
  }

  const second = await httpRequestRaw({
    ...options,
    headers: { ...baseHeaders, Authorization: authHeader },
  });
  return { status: second.status, body: second.body };
}

/**
 * Pure-Node Hikvision ISAPI Authenticated Inspection (Zero subprocesses)
 */
async function inspectHikvisionIsapi(
  device: WireDevice,
  req: AuthInspectRequest
): Promise<AuthenticatedInspectPayload> {
  const username = req.username?.trim() || 'admin';
  const password = req.password ?? '';
  if (!password) {
    throw new Error('Password is required for Hikvision ISAPI inspection.');
  }

  const openPorts = new Set((device.services || []).filter(s => s.status === 'Open').map(s => s.port));
  const candidateTargets: Array<{ port: number; useTls: boolean }> = [];
  if (req.port) {
    candidateTargets.push({ port: req.port, useTls: Boolean(req.useTls ?? (req.port === 443 || req.port === 8443)) });
  } else {
    if (openPorts.has(443)) candidateTargets.push({ port: 443, useTls: true });
    if (openPorts.has(8443)) candidateTargets.push({ port: 8443, useTls: true });
    if (openPorts.has(80)) candidateTargets.push({ port: 80, useTls: false });
    if (openPorts.has(8000)) candidateTargets.push({ port: 8000, useTls: false });
    if (openPorts.has(8080)) candidateTargets.push({ port: 8080, useTls: false });
    if (candidateTargets.length === 0) {
      candidateTargets.push({ port: 80, useTls: false }, { port: 443, useTls: true }, { port: 8000, useTls: false });
    }
  }

  let selectedTarget: { port: number; useTls: boolean } | null = null;
  let deviceInfoXml = '';
  let lastStatus = 0;

  for (const t of candidateTargets) {
    try {
      const res = await httpRequestWithAuth({
        ip: device.ip,
        port: t.port,
        useTls: t.useTls,
        method: 'GET',
        path: '/ISAPI/System/deviceInfo',
        username,
        password,
        headers: { Accept: 'application/xml, text/xml' },
      });
      lastStatus = res.status;
      if (res.status === 200 && /<DeviceInfo/i.test(res.body)) {
        selectedTarget = t;
        deviceInfoXml = res.body;
        break;
      }
      if (res.status === 401) {
        throw new Error('Authentication failed (HTTP 401): verify camera username and password.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('HTTP 401')) throw err;
    }
  }

  if (!selectedTarget || !deviceInfoXml) {
    throw new Error(
      lastStatus
        ? `Hikvision ISAPI endpoint did not return DeviceInfo (last HTTP ${lastStatus}).`
        : `Could not connect to ISAPI HTTP/HTTPS ports on ${device.ip}.`
    );
  }

  const now = new Date().toISOString();
  const evidence: DiscoveryEvidence[] = [];

  const model = cleanXmlTag(deviceInfoXml, 'model');
  const serialNumber = cleanXmlTag(deviceInfoXml, 'serialNumber');
  const firmwareVersion = cleanXmlTag(deviceInfoXml, 'firmwareVersion');
  const firmwareDate = cleanXmlTag(deviceInfoXml, 'firmwareReleasedDate');
  const hardwareVersion = cleanXmlTag(deviceInfoXml, 'hardwareVersion');
  const deviceName = cleanXmlTag(deviceInfoXml, 'deviceName');
  const deviceType = cleanXmlTag(deviceInfoXml, 'deviceType');
  const manufacturer = cleanXmlTag(deviceInfoXml, 'manufacturer') || 'Hikvision';

  const fwFull = [firmwareVersion, firmwareDate].filter(Boolean).join(' ');
  if (model) evidence.push({ source: 'ISAPI', ip: device.ip, key: 'isapi_model', value: model, observedAt: now });
  if (serialNumber) evidence.push({ source: 'ISAPI', ip: device.ip, key: 'isapi_serial', value: serialNumber, observedAt: now });
  if (fwFull) evidence.push({ source: 'ISAPI', ip: device.ip, key: 'isapi_firmware', value: fwFull, observedAt: now });
  if (deviceName) evidence.push({ source: 'ISAPI', ip: device.ip, key: 'isapi_device_name', value: deviceName, observedAt: now });
  if (hardwareVersion) evidence.push({ source: 'ISAPI', ip: device.ip, key: 'isapi_hardware_version', value: hardwareVersion, observedAt: now });

  // Fetch status, storage HDD/SD, and streaming channels in parallel
  const [statusRes, hddRes, chanRes] = await Promise.all([
    httpRequestWithAuth({
      ip: device.ip,
      port: selectedTarget.port,
      useTls: selectedTarget.useTls,
      method: 'GET',
      path: '/ISAPI/System/status',
      username,
      password,
    }).catch(() => null),
    httpRequestWithAuth({
      ip: device.ip,
      port: selectedTarget.port,
      useTls: selectedTarget.useTls,
      method: 'GET',
      path: '/ISAPI/System/Storage/hdd',
      username,
      password,
    }).catch(() => null),
    httpRequestWithAuth({
      ip: device.ip,
      port: selectedTarget.port,
      useTls: selectedTarget.useTls,
      method: 'GET',
      path: '/ISAPI/Streaming/channels',
      username,
      password,
    }).catch(() => null),
  ]);

  let uptime: string | undefined;
  let cpuSummary: string | undefined;
  let memoryGb: number | undefined;

  if (statusRes?.status === 200) {
    const upSec = Number(cleanXmlTag(statusRes.body, 'deviceUpTime'));
    if (!Number.isNaN(upSec) && upSec > 0) {
      const days = Math.floor(upSec / 86400);
      const hrs = Math.floor((upSec % 86400) / 3600);
      const mins = Math.floor((upSec % 3600) / 60);
      uptime = days > 0 ? `${days}d ${hrs}h ${mins}m` : `${hrs}h ${mins}m`;
    }
    const cpuUtil = cleanXmlTag(statusRes.body, 'cpuUtilization');
    const memUsage = cleanXmlTag(statusRes.body, 'memoryUsage');
    if (cpuUtil) cpuSummary = `Embedded SoC (${cpuUtil}% load)`;
    if (memUsage) {
      evidence.push({ source: 'ISAPI', ip: device.ip, key: 'memory_usage', value: `${memUsage}%`, observedAt: now });
    }
  }

  const storageVolumes: StorageVolumeInfo[] = [];
  let storageTotalGb = 0;
  if (hddRes?.status === 200) {
    const hddBlocks = hddRes.body.match(/<hdd\b[\s\S]*?<\/hdd>/gi) || [];
    for (const blk of hddBlocks) {
      const hddName = cleanXmlTag(blk, 'hddName') || `Storage #${cleanXmlTag(blk, 'id') || storageVolumes.length + 1}`;
      const capMb = Number(cleanXmlTag(blk, 'capacity'));
      const freeMb = Number(cleanXmlTag(blk, 'freeSpace'));
      const st = cleanXmlTag(blk, 'status');
      const totalGb = !Number.isNaN(capMb) && capMb > 0 ? Math.round((capMb / 1024) * 10) / 10 : undefined;
      const freeGb = !Number.isNaN(freeMb) && freeMb >= 0 ? Math.round((freeMb / 1024) * 10) / 10 : undefined;
      if (totalGb) storageTotalGb += totalGb;
      storageVolumes.push({ name: hddName, totalGb, freeGb, status: st });
    }
  }

  const capabilitiesList: InstalledSoftwareItem[] = [];
  if (fwFull) {
    capabilitiesList.push({
      name: `Hikvision Firmware (${deviceType || 'IP Camera'})`,
      version: fwFull,
      publisher: 'Hikvision Digital Technology',
    });
  }
  if (chanRes?.status === 200) {
    const chBlocks = chanRes.body.match(/<StreamingChannel\b[\s\S]*?<\/StreamingChannel>/gi) || [];
    for (const ch of chBlocks.slice(0, 32)) {
      const chName = cleanXmlTag(ch, 'channelName') || `Channel ${cleanXmlTag(ch, 'id') || ''}`.trim();
      const codec = cleanXmlTag(ch, 'videoCodecType');
      const w = cleanXmlTag(ch, 'videoResolutionWidth');
      const h = cleanXmlTag(ch, 'videoResolutionHeight');
      const resText = w && h ? `${w}x${h}` : undefined;
      capabilitiesList.push({
        name: `Video Stream: ${chName}`,
        version: [codec, resText].filter(Boolean).join(' · ') || undefined,
        publisher: 'ISAPI Streaming',
      });
    }
  }

  return {
    protocolUsed: `Hikvision ISAPI (${selectedTarget.useTls ? 'HTTPS' : 'HTTP'}:${selectedTarget.port})`,
    vendor: manufacturer,
    os: fwFull ? `Hikvision Embedded (${fwFull})` : undefined,
    hardware: {
      make: manufacturer,
      model,
      modelNumber: model,
      serialNumber,
      firmware: fwFull || undefined,
      board: hardwareVersion,
      cpu: cpuSummary,
      memoryGb,
      uptime,
      storageTotalGb: storageTotalGb > 0 ? Math.round(storageTotalGb * 10) / 10 : undefined,
      storageVolumes: storageVolumes.length > 0 ? storageVolumes : undefined,
      authMethod: 'Hikvision ISAPI (Digest)',
      lastAuthenticatedScanAt: now,
      detectedVia: ['ISAPI (Authenticated)'],
    },
    installedSoftware: capabilitiesList,
    evidence,
    message: `Pulled Hikvision ISAPI hardware, firmware${storageVolumes.length ? `, and ${storageVolumes.length} storage volume(s)` : ''} from ${device.ip}.`,
  };
}

/**
 * Pure-Node ONVIF Authenticated Inspection (WS-Security UsernameToken)
 */
async function inspectOnvifAuth(
  device: WireDevice,
  req: AuthInspectRequest
): Promise<AuthenticatedInspectPayload> {
  const username = req.username?.trim() || 'admin';
  const password = req.password ?? '';
  if (!password) {
    throw new Error('Password is required for ONVIF authentication.');
  }

  const nonceBytes = crypto.randomBytes(16);
  const created = new Date().toISOString();
  const digest = crypto
    .createHash('sha1')
    .update(Buffer.concat([nonceBytes, Buffer.from(created, 'utf8'), Buffer.from(password, 'utf8')]))
    .digest('base64');
  const nonceB64 = nonceBytes.toString('base64');

  const soapBody =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:tds="http://www.onvif.org/ver10/device/wsdl">' +
    '<soap:Header>' +
    '<Security xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">' +
    '<UsernameToken>' +
    `<Username>${username.replace(/[<>&]/g, '')}</Username>` +
    `<Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">${digest}</Password>` +
    `<Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonceB64}</Nonce>` +
    `<Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">${created}</Created>` +
    '</UsernameToken>' +
    '</Security>' +
    '</soap:Header>' +
    '<soap:Body><tds:GetDeviceInformation/></soap:Body>' +
    '</soap:Envelope>';

  const openPorts = new Set((device.services || []).filter(s => s.status === 'Open').map(s => s.port));
  const candidatePorts = req.port
    ? [req.port]
    : Array.from(new Set([...[80, 8000, 8899, 8080].filter(p => openPorts.has(p)), 80, 8000, 8899]));

  let respXml = '';
  let usedPort = 0;

  for (const port of candidatePorts) {
    try {
      const res = await httpRequestWithAuth({
        ip: device.ip,
        port,
        useTls: Boolean(req.useTls),
        method: 'POST',
        path: '/onvif/device_service',
        username,
        password,
        headers: {
          'Content-Type': 'application/soap+xml; charset=utf-8',
        },
        body: soapBody,
      });
      if (res.status === 200 && res.body.includes('GetDeviceInformationResponse')) {
        respXml = res.body;
        usedPort = port;
        break;
      }
      if (res.status === 401) {
        throw new Error('ONVIF authentication rejected (HTTP 401): verify credentials.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('HTTP 401')) throw err;
    }
  }

  if (!respXml) {
    throw new Error(`ONVIF GetDeviceInformation did not succeed on ${device.ip}.`);
  }

  const now = new Date().toISOString();
  const make = cleanXmlTag(respXml, 'Manufacturer');
  const model = cleanXmlTag(respXml, 'Model');
  const firmware = cleanXmlTag(respXml, 'FirmwareVersion');
  const serialNumber = cleanXmlTag(respXml, 'SerialNumber');
  const hardwareId = cleanXmlTag(respXml, 'HardwareId');

  const evidence: DiscoveryEvidence[] = [];
  if (make) evidence.push({ source: 'ONVIF', ip: device.ip, key: 'onvif_manufacturer', value: make, observedAt: now });
  if (model) evidence.push({ source: 'ONVIF', ip: device.ip, key: 'onvif_model', value: model, observedAt: now });
  if (firmware) evidence.push({ source: 'ONVIF', ip: device.ip, key: 'onvif_firmware', value: firmware, observedAt: now });
  if (serialNumber) evidence.push({ source: 'ONVIF', ip: device.ip, key: 'onvif_serial', value: serialNumber, observedAt: now });

  return {
    protocolUsed: `ONVIF WS-Security (port ${usedPort})`,
    vendor: make,
    os: firmware ? `ONVIF Firmware ${firmware}` : undefined,
    hardware: {
      make,
      model,
      modelNumber: model,
      serialNumber,
      firmware,
      board: hardwareId,
      authMethod: 'ONVIF (Authenticated)',
      lastAuthenticatedScanAt: now,
      detectedVia: ['ONVIF (Authenticated)'],
    },
    installedSoftware: firmware
      ? [{ name: `${make || 'ONVIF'} Firmware`, version: firmware, publisher: make }]
      : [],
    evidence,
    message: `Retrieved ONVIF device details (${model || make || device.ip}).`,
  };
}

/**
 * Local Host Inventory or Remote Windows WinRM/CIM Read-Only Inspection.
 * - Zero base64 -EncodedCommand (avoids EDR obfuscation alerts)
 * - Zero passwords on CLI arguments (passed via short-lived child env)
 * - Uses WSMan CIM sessions & StdRegProv (no DCOM/WMI or raw SMB lateral execution)
 */
async function inspectWindowsWinRmOrLocal(
  device: WireDevice,
  req: AuthInspectRequest
): Promise<AuthenticatedInspectPayload> {
  const isLocal = Boolean(device.isLocalHost);
  if (!isLocal && (!req.username?.trim() || !req.password)) {
    throw new Error('Admin username and password are required for remote Windows WinRM inspection.');
  }

  if (process.platform !== 'win32') {
    if (isLocal) {
      return inspectPosixLocalHost(device);
    }
    throw new Error(
      'Remote Windows WinRM/CIM inspection requires SeefScan to run on a Windows host (or enable SSH on the target and choose SSH).'
    );
  }

  const targetUser = req.domain?.trim()
    ? `${req.domain.trim()}\\${req.username?.trim()}`
    : req.username?.trim() || '';
  const port = req.port || (req.useTls ? 5986 : 5985);
  const useTlsFlag = req.useTls ?? port === 5986;

  // Transparent, unencoded PowerShell script read from stdin (no -EncodedCommand, no secrets in script text)
  const psScript = isLocal
    ? `
$ErrorActionPreference = 'SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem
$cs = Get-CimInstance Win32_ComputerSystem
$bios = Get-CimInstance Win32_BIOS
$board = Get-CimInstance Win32_BaseBoard
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$disks = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {
  [pscustomobject]@{
    name = $_.DeviceID
    totalGb = if ($_.Size) { [math]::Round($_.Size / 1GB, 1) } else { $null }
    freeGb = if ($_.FreeSpace) { [math]::Round($_.FreeSpace / 1GB, 1) } else { $null }
    status = $_.VolumeName
  }
})
$sw = @()
$paths = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
foreach ($p in $paths) {
  Get-ItemProperty $p | Where-Object { $_.DisplayName } | ForEach-Object {
    $sw += [pscustomobject]@{
      name = [string]$_.DisplayName
      version = if ($_.DisplayVersion) { [string]$_.DisplayVersion } else { $null }
      publisher = if ($_.Publisher) { [string]$_.Publisher } else { $null }
      installDate = if ($_.InstallDate) { [string]$_.InstallDate } else { $null }
    }
  }
}
$sw = @($sw | Sort-Object name -Unique | Select-Object -First 500)
[pscustomobject]@{
  ok = $true
  osCaption = $os.Caption
  osVersion = $os.Version
  osBuild = $os.BuildNumber
  osArch = $os.OSArchitecture
  lastBoot = if ($os.LastBootUpTime) { $os.LastBootUpTime.ToString('o') } else { $null }
  make = $cs.Manufacturer
  model = $cs.Model
  domain = $cs.Domain
  ramGb = if ($cs.TotalPhysicalMemory) { [math]::Round($cs.TotalPhysicalMemory / 1GB, 1) } else { $null }
  serial = $bios.SerialNumber
  biosVersion = $bios.SMBIOSBIOSVersion
  board = ($board.Manufacturer + ' ' + $board.Product).Trim()
  cpu = if ($cpu) { "$($cpu.Name) ($($cpu.NumberOfCores)C/$($cpu.NumberOfLogicalProcessors)T)".Trim() } else { $null }
  disks = $disks
  software = $sw
} | ConvertTo-Json -Depth 5 -Compress
`
    : `
$ErrorActionPreference = 'Stop'
$user = $env:SEEFSCAN_AUTH_USER
$pass = $env:SEEFSCAN_AUTH_PASS
$sec = ConvertTo-SecureString $pass -AsPlainText -Force
$cred = New-Object System.Management.Automation.PSCredential($user, $sec)
$opt = New-CimSessionOption -Protocol Wsman -UseSsl:$${useTlsFlag ? 'true' : 'false'} -SkipCACheck -SkipCNCheck
$sess = New-CimSession -ComputerName '${device.ip.replace(/'/g, '')}' -Port ${port} -Credential $cred -SessionOption $opt -OperationTimeoutSec 15
try {
  $os = Get-CimInstance -CimSession $sess -ClassName Win32_OperatingSystem
  $cs = Get-CimInstance -CimSession $sess -ClassName Win32_ComputerSystem
  $bios = Get-CimInstance -CimSession $sess -ClassName Win32_BIOS
  $board = Get-CimInstance -CimSession $sess -ClassName Win32_BaseBoard -ErrorAction SilentlyContinue
  $cpu = Get-CimInstance -CimSession $sess -ClassName Win32_Processor | Select-Object -First 1
  $disks = @(Get-CimInstance -CimSession $sess -ClassName Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {
    [pscustomobject]@{
      name = $_.DeviceID
      totalGb = if ($_.Size) { [math]::Round($_.Size / 1GB, 1) } else { $null }
      freeGb = if ($_.FreeSpace) { [math]::Round($_.FreeSpace / 1GB, 1) } else { $null }
      status = $_.VolumeName
    }
  })

  # Read-only Uninstall registry enumeration via CIM StdRegProv (no remote script execution)
  $HKLM = [uint32]2147483650
  $swMap = @{}
  foreach ($rootKey in @('SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall')) {
    $enumRes = Invoke-CimMethod -CimSession $sess -Namespace root/default -ClassName StdRegProv -MethodName EnumKey -Arguments @{ hDefKey = $HKLM; sSubKeyName = $rootKey } -ErrorAction SilentlyContinue
    if ($enumRes -and $enumRes.sNames) {
      foreach ($sub in ($enumRes.sNames | Select-Object -First 450)) {
        $fullSub = "$rootKey\\$sub"
        $dn = Invoke-CimMethod -CimSession $sess -Namespace root/default -ClassName StdRegProv -MethodName GetStringValue -Arguments @{ hDefKey = $HKLM; sSubKeyName = $fullSub; sValueName = 'DisplayName' } -ErrorAction SilentlyContinue
        if ($dn -and $dn.sValue) {
          $dv = Invoke-CimMethod -CimSession $sess -Namespace root/default -ClassName StdRegProv -MethodName GetStringValue -Arguments @{ hDefKey = $HKLM; sSubKeyName = $fullSub; sValueName = 'DisplayVersion' } -ErrorAction SilentlyContinue
          $pub = Invoke-CimMethod -CimSession $sess -Namespace root/default -ClassName StdRegProv -MethodName GetStringValue -Arguments @{ hDefKey = $HKLM; sSubKeyName = $fullSub; sValueName = 'Publisher' } -ErrorAction SilentlyContinue
          $dt = Invoke-CimMethod -CimSession $sess -Namespace root/default -ClassName StdRegProv -MethodName GetStringValue -Arguments @{ hDefKey = $HKLM; sSubKeyName = $fullSub; sValueName = 'InstallDate' } -ErrorAction SilentlyContinue
          $keyName = [string]$dn.sValue
          if (-not $swMap.ContainsKey($keyName)) {
            $swMap[$keyName] = [pscustomobject]@{
              name = $keyName
              version = if ($dv.sValue) { [string]$dv.sValue } else { $null }
              publisher = if ($pub.sValue) { [string]$pub.sValue } else { $null }
              installDate = if ($dt.sValue) { [string]$dt.sValue } else { $null }
            }
          }
        }
      }
    }
  }
  $sw = @($swMap.Values | Sort-Object name | Select-Object -First 500)
  [pscustomobject]@{
    ok = $true
    osCaption = $os.Caption
    osVersion = $os.Version
    osBuild = $os.BuildNumber
    osArch = $os.OSArchitecture
    lastBoot = if ($os.LastBootUpTime) { $os.LastBootUpTime.ToString('o') } else { $null }
    make = $cs.Manufacturer
    model = $cs.Model
    domain = $cs.Domain
    ramGb = if ($cs.TotalPhysicalMemory) { [math]::Round($cs.TotalPhysicalMemory / 1GB, 1) } else { $null }
    serial = $bios.SerialNumber
    biosVersion = $bios.SMBIOSBIOSVersion
    board = if ($board) { ($board.Manufacturer + ' ' + $board.Product).Trim() } else { $null }
    cpu = if ($cpu) { "$($cpu.Name) ($($cpu.NumberOfCores)C/$($cpu.NumberOfLogicalProcessors)T)".Trim() } else { $null }
    disks = $disks
    software = $sw
  } | ConvertTo-Json -Depth 5 -Compress
} finally {
  if ($sess) { Remove-CimSession -CimSession $sess -ErrorAction SilentlyContinue }
}
`;

  const env = { ...process.env };
  if (!isLocal) {
    env.SEEFSCAN_AUTH_USER = targetUser;
    env.SEEFSCAN_AUTH_PASS = req.password || '';
  }

  const rawJson = await new Promise<string>((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
      env,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      reject(new Error('WinRM/CIM inspection timed out after 30s.'));
    }, 30_000);

    child.stdout.on('data', d => { stdout += d.toString('utf8'); });
    child.stderr.on('data', d => { stderr += d.toString('utf8'); });
    child.on('error', err => {
      clearTimeout(timer);
      reject(new Error(`Could not invoke PowerShell WinRM client: ${err.message}`));
    });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0 || !stdout.trim()) {
        reject(new Error((stderr || stdout || `PowerShell exited with code ${code}`).trim().slice(0, 400)));
      } else {
        resolve(stdout.trim());
      }
    });
    child.stdin.write(psScript);
    child.stdin.end();
  });

  const parsed = JSON.parse(rawJson.split(/\r?\n/).pop() || rawJson) as {
    osCaption?: string;
    osVersion?: string;
    osBuild?: string;
    osArch?: string;
    lastBoot?: string;
    make?: string;
    model?: string;
    domain?: string;
    ramGb?: number;
    serial?: string;
    biosVersion?: string;
    board?: string;
    cpu?: string;
    disks?: StorageVolumeInfo[];
    software?: InstalledSoftwareItem[];
  };

  const now = new Date().toISOString();
  let uptime: string | undefined;
  if (parsed.lastBoot) {
    const diffMs = Math.max(0, Date.now() - new Date(parsed.lastBoot).getTime());
    const mins = Math.floor(diffMs / 60000);
    const hrs = Math.floor(mins / 60);
    const days = Math.floor(hrs / 24);
    uptime = days > 0 ? `${days}d ${hrs % 24}h` : `${hrs}h ${mins % 60}m`;
  }

  const disks = Array.isArray(parsed.disks) ? parsed.disks : [];
  const totalDiskGb = disks.reduce((acc, d) => acc + (d.totalGb || 0), 0);
  const software = Array.isArray(parsed.software) ? parsed.software : [];
  const osLabel = [parsed.osCaption?.trim(), parsed.osBuild ? `(Build ${parsed.osBuild})` : undefined]
    .filter(Boolean)
    .join(' ');

  const evidence: DiscoveryEvidence[] = [];
  if (osLabel) evidence.push({ source: 'WinRM', ip: device.ip, key: 'os_version', value: osLabel, observedAt: now });
  if (parsed.serial) evidence.push({ source: 'WinRM', ip: device.ip, key: 'bios_serial', value: parsed.serial, observedAt: now });
  if (parsed.model) evidence.push({ source: 'WinRM', ip: device.ip, key: 'system_model', value: `${parsed.make || ''} ${parsed.model}`.trim(), observedAt: now });
  if (parsed.cpu) evidence.push({ source: 'WinRM', ip: device.ip, key: 'cpu', value: parsed.cpu, observedAt: now });

  return {
    protocolUsed: isLocal ? 'Local Windows CIM' : `WinRM / CIM (${useTlsFlag ? 'HTTPS' : 'HTTP'}:${port})`,
    vendor: parsed.make?.trim(),
    os: osLabel || undefined,
    hardware: {
      make: parsed.make?.trim(),
      model: parsed.model?.trim(),
      serialNumber: parsed.serial?.trim(),
      biosVersion: parsed.biosVersion?.trim(),
      board: parsed.board?.trim(),
      cpu: parsed.cpu?.trim(),
      memoryGb: parsed.ramGb,
      architecture: parsed.osArch?.trim(),
      osBuild: parsed.osBuild?.trim(),
      domainOrWorkgroup: parsed.domain?.trim(),
      uptime,
      storageTotalGb: totalDiskGb > 0 ? Math.round(totalDiskGb * 10) / 10 : undefined,
      storageVolumes: disks.length > 0 ? disks : undefined,
      authMethod: isLocal ? 'Local CIM' : 'WinRM / CIM',
      lastAuthenticatedScanAt: now,
      detectedVia: [isLocal ? 'Local CIM' : 'WinRM / CIM'],
    },
    installedSoftware: software,
    evidence,
    message: `Collected hardware, OS (${osLabel || 'Windows'}), and ${software.length} installed software packages.`,
  };
}

function parseLinuxRelease(raw: string): string | undefined {
  const pretty = raw.match(/^PRETTY_NAME="?([^"\n]+)"?/m);
  if (pretty) return pretty[1].trim();
  const name = raw.match(/^NAME="?([^"\n]+)"?/m)?.[1]?.trim();
  const ver = raw.match(/^VERSION="?([^"\n]+)"?/m)?.[1]?.trim();
  return [name, ver].filter(Boolean).join(' ') || undefined;
}

function parseSshInventoryOutput(ip: string, stdout: string, methodLabel: string): AuthenticatedInspectPayload {
  const getSection = (tag: string): string => {
    const m = stdout.match(new RegExp(`===SEEF_${tag}===\\r?\\n([\\s\\S]*?)(?=\\r?\\n===SEEF_|\\s*$)`, 'i'));
    return m ? m[1].trim() : '';
  };

  const now = new Date().toISOString();
  const uname = getSection('UNAME');
  const osRel = getSection('OSREL');
  const swVers = getSection('SWVERS');
  const cpuRaw = getSection('CPU');
  const memRaw = getSection('MEM');
  const dmiRaw = getSection('DMI');
  const dfRaw = getSection('DF');
  const uptimeRaw = getSection('UPTIME');
  const pkgRaw = getSection('PKGS');

  let osName = parseLinuxRelease(osRel);
  if (!osName && swVers) {
    const prod = swVers.match(/ProductName:\s*(.+)/i)?.[1]?.trim();
    const ver = swVers.match(/ProductVersion:\s*(.+)/i)?.[1]?.trim();
    const build = swVers.match(/BuildVersion:\s*(.+)/i)?.[1]?.trim();
    osName = [prod, ver, build ? `(${build})` : undefined].filter(Boolean).join(' ');
  }
  if (!osName && uname) osName = uname;

  const arch = uname.split(/\s+/).pop();
  const cpuModel =
    cpuRaw.match(/Model name:\s*(.+)/i)?.[1]?.trim() ||
    cpuRaw.match(/model name\s*:\s*(.+)/i)?.[1]?.trim() ||
    cpuRaw.split(/\r?\n/)[0]?.trim();

  let memoryGb: number | undefined;
  const memKb = Number(memRaw.match(/MemTotal:\s*(\d+)/i)?.[1] || memRaw.trim());
  if (!Number.isNaN(memKb) && memKb > 0) {
    // if > 10^9 it's bytes (macOS sysctl hw.memsize), else kB (/proc/meminfo)
    memoryGb = memKb > 1_000_000_000
      ? Math.round((memKb / (1024 * 1024 * 1024)) * 10) / 10
      : Math.round((memKb / (1024 * 1024)) * 10) / 10;
  }

  const dmiLines = dmiRaw.split(/\r?\n/).map(s => s.trim());
  const make = dmiLines[0] && dmiLines[0] !== '-' ? dmiLines[0] : undefined;
  const model = dmiLines[1] && dmiLines[1] !== '-' ? dmiLines[1] : undefined;
  const serial = dmiLines[2] && dmiLines[2] !== '-' ? dmiLines[2] : undefined;
  const biosVer = dmiLines[3] && dmiLines[3] !== '-' ? dmiLines[3] : undefined;

  const storageVolumes: StorageVolumeInfo[] = [];
  let storageTotalGb = 0;
  for (const line of dfRaw.split(/\r?\n/).slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length >= 6 && (cols[5] === '/' || cols[5].startsWith('/mnt') || cols[5].startsWith('/home') || cols[5].startsWith('/var'))) {
      const totalKb = Number(cols[1]);
      const availKb = Number(cols[3]);
      if (!Number.isNaN(totalKb) && totalKb > 0) {
        const totalGb = Math.round((totalKb / (1024 * 1024)) * 10) / 10;
        const freeGb = !Number.isNaN(availKb) ? Math.round((availKb / (1024 * 1024)) * 10) / 10 : undefined;
        storageTotalGb += totalGb;
        storageVolumes.push({ name: cols[5], totalGb, freeGb, status: cols[0] });
      }
    }
  }

  const software: InstalledSoftwareItem[] = [];
  for (const line of pkgRaw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split('\t');
    software.push({
      name: parts[0].trim(),
      version: parts[1]?.trim() || undefined,
    });
    if (software.length >= 500) break;
  }

  const evidence: DiscoveryEvidence[] = [];
  if (osName) evidence.push({ source: 'SSH', ip, key: 'os_release', value: osName, observedAt: now });
  if (cpuModel) evidence.push({ source: 'SSH', ip, key: 'cpu', value: cpuModel, observedAt: now });
  if (serial) evidence.push({ source: 'SSH', ip, key: 'serial_number', value: serial, observedAt: now });

  return {
    protocolUsed: methodLabel,
    vendor: make,
    os: osName,
    hardware: {
      make,
      model,
      serialNumber: serial,
      biosVersion: biosVer,
      cpu: cpuModel,
      memoryGb,
      architecture: arch,
      uptime: uptimeRaw || undefined,
      storageTotalGb: storageTotalGb > 0 ? Math.round(storageTotalGb * 10) / 10 : undefined,
      storageVolumes: storageVolumes.length > 0 ? storageVolumes : undefined,
      authMethod: methodLabel,
      lastAuthenticatedScanAt: now,
      detectedVia: [methodLabel],
    },
    installedSoftware: software,
    evidence,
    message: `Collected ${osName || 'POSIX'} system info and ${software.length} installed packages.`,
  };
}

async function inspectPosixLocalHost(device: WireDevice): Promise<AuthenticatedInspectPayload> {
  const now = new Date().toISOString();
  const cpus = os.cpus();
  const cpuLabel = cpus[0]?.model ? `${cpus[0].model.trim()} (${cpus.length}T)` : undefined;
  const memGb = Math.round((os.totalmem() / (1024 * 1024 * 1024)) * 10) / 10;
  const upSec = Math.floor(os.uptime());
  const days = Math.floor(upSec / 86400);
  const hrs = Math.floor((upSec % 86400) / 3600);
  const uptime = days > 0 ? `${days}d ${hrs}h` : `${hrs}h ${Math.floor((upSec % 3600) / 60)}m`;

  let osRelease = `${os.type()} ${os.release()}`;
  try {
    if (fs.existsSync('/etc/os-release')) {
      const parsed = parseLinuxRelease(fs.readFileSync('/etc/os-release', 'utf8'));
      if (parsed) osRelease = parsed;
    }
  } catch { /* ignore */ }

  return {
    protocolUsed: 'Local Host OS',
    os: osRelease,
    hardware: {
      cpu: cpuLabel,
      memoryGb: memGb,
      architecture: os.arch(),
      uptime,
      authMethod: 'Local Host OS',
      lastAuthenticatedScanAt: now,
      detectedVia: ['Local Host OS'],
    },
    installedSoftware: [],
    evidence: [{ source: 'SSH', ip: device.ip, key: 'local_os', value: osRelease, observedAt: now }],
    message: `Refreshed local host inventory (${osRelease}).`,
  };
}

/**
 * Standard OpenSSH Read-Only Inspection (Key auth or ephemeral SSH_ASKPASS, zero passwords on CLI)
 */
async function inspectSsh(
  device: WireDevice,
  req: AuthInspectRequest
): Promise<AuthenticatedInspectPayload> {
  const username = req.username?.trim();
  if (!username) {
    throw new Error('Username is required for SSH inspection.');
  }
  const port = req.port || 22;

  const remoteCmd = [
    'echo "===SEEF_UNAME==="; uname -srm',
    'echo "===SEEF_OSREL==="; cat /etc/os-release 2>/dev/null || true',
    'echo "===SEEF_SWVERS==="; sw_vers 2>/dev/null || true',
    'echo "===SEEF_CPU==="; (lscpu 2>/dev/null | grep -i "Model name" | head -n1) || grep -m1 "model name" /proc/cpuinfo 2>/dev/null || sysctl -n machdep.cpu.brand_string 2>/dev/null || true',
    'echo "===SEEF_MEM==="; grep -m1 MemTotal /proc/meminfo 2>/dev/null || sysctl -n hw.memsize 2>/dev/null || true',
    'echo "===SEEF_DMI==="; echo "$(cat /sys/class/dmi/id/sys_vendor 2>/dev/null || echo -)"; echo "$(cat /sys/class/dmi/id/product_name 2>/dev/null || echo -)"; echo "$(cat /sys/class/dmi/id/product_serial 2>/dev/null || echo -)"; echo "$(cat /sys/class/dmi/id/bios_version 2>/dev/null || echo -)"',
    'echo "===SEEF_DF==="; df -Pk 2>/dev/null || true',
    'echo "===SEEF_UPTIME==="; uptime -p 2>/dev/null || uptime 2>/dev/null || true',
    'echo "===SEEF_PKGS==="; if command -v dpkg-query >/dev/null 2>&1; then dpkg-query -W -f="${Package}\\t${Version}\\n" 2>/dev/null | head -n 500; elif command -v rpm >/dev/null 2>&1; then rpm -qa --qf "%{NAME}\\t%{VERSION}-%{RELEASE}\\n" 2>/dev/null | head -n 500; elif command -v apk >/dev/null 2>&1; then apk info -v 2>/dev/null | head -n 500; elif command -v brew >/dev/null 2>&1; then brew list --versions 2>/dev/null | tr " " "\\t" | head -n 500; fi',
  ].join('; ');

  const sshArgs = [
    '-p', String(port),
    '-o', 'ConnectTimeout=8',
    '-o', 'StrictHostKeyChecking=accept-new',
    '-o', 'NumberOfPasswordPrompts=1',
  ];
  if (req.privateKeyPath?.trim()) {
    sshArgs.push('-i', req.privateKeyPath.trim(), '-o', 'BatchMode=yes');
  } else if (!req.password) {
    sshArgs.push('-o', 'BatchMode=yes');
  }
  sshArgs.push(`${username}@${device.ip}`, remoteCmd);

  let askpassPath: string | null = null;
  const env: NodeJS.ProcessEnv = { ...process.env };

  try {
    if (req.password && !req.privateKeyPath) {
      const tmpName = `seefscan-askpass-${crypto.randomBytes(8).toString('hex')}${process.platform === 'win32' ? '.cmd' : '.sh'}`;
      askpassPath = path.join(os.tmpdir(), tmpName);
      if (process.platform === 'win32') {
        const escaped = req.password.replace(/%/g, '%%');
        fs.writeFileSync(askpassPath, `@echo off\r\necho ${escaped}\r\n`, { mode: 0o700 });
      } else {
        const escaped = req.password.replace(/'/g, `'\\''`);
        fs.writeFileSync(askpassPath, `#!/bin/sh\nprintf '%s\\n' '${escaped}'\n`, { mode: 0o700 });
      }
      env.SSH_ASKPASS = askpassPath;
      env.SSH_ASKPASS_REQUIRE = 'force';
      env.DISPLAY = env.DISPLAY || 'seefscan:0';
    }

    const stdout = await new Promise<string>((resolve, reject) => {
      const child = spawn('ssh', sshArgs, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      let errOut = '';
      const timer = setTimeout(() => {
        try { child.kill('SIGTERM'); } catch { /* ignore */ }
        reject(new Error('SSH connection timed out.'));
      }, 20_000);

      child.stdout.on('data', d => { out += d.toString('utf8'); });
      child.stderr.on('data', d => { errOut += d.toString('utf8'); });
      child.on('error', err => {
        clearTimeout(timer);
        reject(new Error(`Could not launch OpenSSH client: ${err.message}`));
      });
      child.on('close', code => {
        clearTimeout(timer);
        if (code !== 0 || !out.includes('===SEEF_UNAME===')) {
          reject(new Error((errOut || out || `SSH exited with code ${code}`).trim().slice(0, 350)));
        } else {
          resolve(out);
        }
      });
    });

    return parseSshInventoryOutput(device.ip, stdout, `SSH (port ${port})`);
  } finally {
    if (askpassPath) {
      try { fs.unlinkSync(askpassPath); } catch { /* ignore */ }
    }
  }
}

export function resolveAutoProtocol(device: WireDevice): Exclude<AuthInspectProtocol, 'auto'> {
  if (device.isLocalHost) return 'winrm';
  const openPorts = new Set((device.services || []).filter(s => s.status === 'Open').map(s => s.port));
  const v = (device.vendor || '').toLowerCase();
  const osLower = (device.os || '').toLowerCase();

  if (device.type === 'Camera' || v.includes('hikvision') || openPorts.has(554) || openPorts.has(8000)) {
    return v.includes('hikvision') || openPorts.has(8000) ? 'hikvision-isapi' : 'onvif';
  }
  if (openPorts.has(5985) || openPorts.has(5986) || osLower.includes('windows')) {
    return 'winrm';
  }
  if (openPorts.has(22) || osLower.includes('linux') || osLower.includes('ubuntu') || osLower.includes('debian') || osLower.includes('mac')) {
    return 'ssh';
  }
  return 'winrm';
}

export async function runAuthenticatedInspection(
  device: WireDevice,
  req: AuthInspectRequest
): Promise<AuthenticatedInspectPayload> {
  const chosen = req.protocol === 'auto' ? resolveAutoProtocol(device) : req.protocol;

  switch (chosen) {
    case 'hikvision-isapi':
      return inspectHikvisionIsapi(device, req);
    case 'onvif':
      return inspectOnvifAuth(device, req);
    case 'ssh':
      return inspectSsh(device, req);
    case 'winrm':
    default:
      return inspectWindowsWinRmOrLocal(device, req);
  }
}

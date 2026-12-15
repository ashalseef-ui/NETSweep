import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import { promisify } from 'node:util';
import { Client as SshClient } from 'ssh2';
import type {
  SoftwareAuditRequest,
  SoftwareInventoryReport,
  SoftwarePackage,
  SoftwarePatch,
} from './types.ts';

const execFileAsync = promisify(execFile);

const MAX_PACKAGES = 600;
const MAX_PATCHES = 200;
const AUDIT_TIMEOUT_MS = 18_000;

const FLAGGED_PACKAGE_PATTERNS = [
  /^telnet(d)?$/i,
  /^rsh(-server|-client)?$/i,
  /^ftp(d)?$/i,
  /^vsftpd$/i,
  /^tftp/i,
  /^nis$/i,
  /^ypbind$/i,
];

const COMMERCIAL_PUBLISHER_PATTERNS = [
  /microsoft/i,
  /adobe/i,
  /vmware/i,
  /oracle/i,
  /jetbrains/i,
  /autodesk/i,
  /citrix/i,
  /atlassian/i,
  /crowdstrike/i,
  /sentinelone/i,
  /symantec/i,
  /mcafee/i,
  /kaspersky/i,
  /cisco/i,
  /zoom/i,
];

function classifyLicense(name: string, publisher?: string, source?: string): SoftwarePackage['licenseStatus'] {
  if (FLAGGED_PACKAGE_PATTERNS.some(re => re.test(name.trim()))) {
    return 'flagged';
  }
  const combined = `${name} ${publisher || ''}`;
  if (COMMERCIAL_PUBLISHER_PATTERNS.some(re => re.test(combined))) {
    return 'licensed';
  }
  if (source === 'dpkg' || source === 'rpm' || source === 'apk' || source === 'homebrew') {
    return 'open-source';
  }
  return 'unknown';
}

function computeComplianceStatus(
  packages: SoftwarePackage[],
  pendingUpdatesCount: number
): SoftwareInventoryReport['complianceStatus'] {
  if (packages.some(p => p.licenseStatus === 'flagged')) {
    return 'review-needed';
  }
  if (pendingUpdatesCount > 0) {
    return 'updates-pending';
  }
  return 'compliant';
}

function sanitizeXmlText(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function validateAuditInput(ip: string, req: SoftwareAuditRequest): void {
  if (!net.isIP(ip)) {
    throw new Error('Target device does not have a valid IP address.');
  }
  const protocol = req.protocol;
  if (protocol !== 'ssh' && protocol !== 'winrm' && protocol !== 'wmi' && protocol !== 'local') {
    throw new Error('Unsupported audit protocol. Choose ssh, winrm, wmi, or local.');
  }
  if (req.port !== undefined) {
    if (!Number.isInteger(req.port) || req.port < 1 || req.port > 65535) {
      throw new Error('Port must be an integer between 1 and 65535.');
    }
  }
  if (protocol !== 'local') {
    const user = (req.username || '').trim();
    if (!user || user.length > 128 || /[\r\n\0]/.test(user)) {
      throw new Error('A valid username is required for remote authentication.');
    }
    if (!req.password && !req.privateKey) {
      throw new Error('A password or private key is required for remote authentication.');
    }
  }
}

async function runFixedCommand(file: string, args: string[], timeoutMs = 8000): Promise<string> {
  try {
    const { stdout } = await execFileAsync(file, args, {
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    });
    return stdout || '';
  } catch {
    return '';
  }
}

function parseUnixOutput(rawOutput: string, protocol: 'ssh' | 'local'): SoftwareInventoryReport {
  const sections = new Map<string, string>();
  const markerRegex = /===([A-Z_]+)===\r?\n([\s\S]*?)(?====[A-Z_]+===|$)/g;
  let match: RegExpExecArray | null;
  while ((match = markerRegex.exec(rawOutput)) !== null) {
    sections.set(match[1], match[2].trim());
  }

  const osSection = sections.get('OS') || '';
  let osName: string | undefined;
  let osVersion: string | undefined;
  let kernelOrBuild: string | undefined;

  for (const line of osSection.split(/\r?\n/)) {
    if (line.startsWith('PRETTY_NAME=')) {
      osName = line.slice('PRETTY_NAME='.length).replace(/^["']|["']$/g, '').trim();
    } else if (line.startsWith('VERSION_ID=')) {
      osVersion = line.slice('VERSION_ID='.length).replace(/^["']|["']$/g, '').trim();
    } else if (line.startsWith('KERNEL=')) {
      kernelOrBuild = line.slice('KERNEL='.length).trim();
    } else if (line.startsWith('MACOS_NAME=') && !osName) {
      osName = line.slice('MACOS_NAME='.length).trim();
    } else if (line.startsWith('MACOS_VER=') && !osVersion) {
      osVersion = line.slice('MACOS_VER='.length).trim();
    }
  }

  const pkgMgr = (sections.get('PKG_MGR') || '').trim() || undefined;
  const pkgLines = (sections.get('PACKAGES') || '').split(/\r?\n/).filter(Boolean);
  const packages: SoftwarePackage[] = [];

  for (const line of pkgLines) {
    if (packages.length >= MAX_PACKAGES) break;
    const parts = line.split('\t');
    const name = (parts[0] || '').trim();
    const version = (parts[1] || '').trim();
    const arch = (parts[2] || '').trim() || undefined;
    if (!name || !version) continue;
    packages.push({
      name,
      version,
      architecture: arch,
      source: pkgMgr,
      licenseStatus: classifyLicense(name, undefined, pkgMgr),
    });
  }

  const updateLines = (sections.get('UPDATES') || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('Listing...') && !l.startsWith('WARNING:'));

  const patches: SoftwarePatch[] = [];
  for (const line of updateLines) {
    if (patches.length >= MAX_PATCHES) break;
    const pkgName = line.split(/[\/\s]/)[0];
    if (!pkgName) continue;
    patches.push({
      id: pkgName,
      title: line.slice(0, 120),
      status: 'pending',
    });
  }

  return {
    auditedAt: new Date().toISOString(),
    protocol,
    osName,
    osVersion,
    kernelOrBuild,
    packageManager: pkgMgr,
    totalPackages: pkgLines.length > packages.length ? pkgLines.length : packages.length,
    installedPatchesCount: 0,
    pendingUpdatesCount: patches.length,
    complianceStatus: computeComplianceStatus(packages, patches.length),
    packages,
    patches,
  };
}

const UNIX_INSPECT_SCRIPT = [
  'echo "===OS==="',
  'if [ -f /etc/os-release ]; then grep -E "^(PRETTY_NAME|VERSION_ID)=" /etc/os-release; fi',
  'if command -v sw_vers >/dev/null 2>&1; then echo "MACOS_NAME=$(sw_vers -productName)"; echo "MACOS_VER=$(sw_vers -productVersion)"; fi',
  'echo "KERNEL=$(uname -srm)"',
  'echo "===PKG_MGR==="',
  'if command -v dpkg-query >/dev/null 2>&1; then',
  '  echo "dpkg"',
  '  echo "===PACKAGES==="',
  '  dpkg-query -W -f="${Package}\\t${Version}\\t${Architecture}\\n" 2>/dev/null | head -n 600',
  '  echo "===UPDATES==="',
  '  if command -v apt >/dev/null 2>&1; then apt list --upgradable 2>/dev/null | head -n 100; fi',
  'elif command -v rpm >/dev/null 2>&1; then',
  '  echo "rpm"',
  '  echo "===PACKAGES==="',
  '  rpm -qa --qf "%{NAME}\\t%{VERSION}-%{RELEASE}\\t%{ARCH}\\n" 2>/dev/null | head -n 600',
  '  echo "===UPDATES==="',
  '  if command -v dnf >/dev/null 2>&1; then dnf check-update -q 2>/dev/null | head -n 100; elif command -v yum >/dev/null 2>&1; then yum check-update -q 2>/dev/null | head -n 100; fi',
  'elif command -v apk >/dev/null 2>&1; then',
  '  echo "apk"',
  '  echo "===PACKAGES==="',
  '  apk info -v 2>/dev/null | sed -E "s/-(r?[0-9].*)/\\t\\1/" | head -n 600',
  '  echo "===UPDATES==="',
  '  apk version -l "<" 2>/dev/null | head -n 100',
  'elif command -v brew >/dev/null 2>&1; then',
  '  echo "homebrew"',
  '  echo "===PACKAGES==="',
  '  brew list --versions 2>/dev/null | awk \'{print $1"\\t"$2"\\tuniversal"}\' | head -n 600',
  '  echo "===UPDATES==="',
  '  brew outdated 2>/dev/null | head -n 100',
  'else',
  '  echo "unknown"',
  '  echo "===PACKAGES==="',
  '  echo "===UPDATES==="',
  'fi',
].join('\n');

async function auditViaSsh(ip: string, req: SoftwareAuditRequest): Promise<SoftwareInventoryReport> {
  const port = req.port ?? 22;
  const username = (req.username || '').trim();

  return new Promise((resolve, reject) => {
    const conn = new SshClient();
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      conn.end();
      reject(new Error(`SSH software audit timed out after ${AUDIT_TIMEOUT_MS / 1000}s.`));
    }, AUDIT_TIMEOUT_MS);

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        conn.end();
      } catch {
        // ignore
      }
      reject(err);
    };

    conn.on('error', err => {
      finishError(new Error(`SSH connection failed: ${err.message}`));
    });

    conn.on('ready', () => {
      conn.exec('sh -s', (err, stream) => {
        if (err) {
          finishError(new Error(`SSH exec failed: ${err.message}`));
          return;
        }
        let stdout = '';
        let stderr = '';
        stream.on('data', (chunk: Buffer) => {
          if (stdout.length < 2 * 1024 * 1024) {
            stdout += chunk.toString('utf8');
          }
        });
        stream.stderr.on('data', (chunk: Buffer) => {
          if (stderr.length < 32 * 1024) {
            stderr += chunk.toString('utf8');
          }
        });
        stream.on('close', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          conn.end();
          if (!stdout.trim() && stderr.trim()) {
            reject(new Error(`SSH inspection failed: ${stderr.trim().slice(0, 200)}`));
            return;
          }
          resolve(parseUnixOutput(stdout, 'ssh'));
        });
        stream.end(UNIX_INSPECT_SCRIPT + '\n');
      });
    });

    const connectConfig: Parameters<SshClient['connect']>[0] = {
      host: ip,
      port,
      username,
      readyTimeout: 8000,
    };
    if (req.privateKey && req.privateKey.trim()) {
      connectConfig.privateKey = req.privateKey;
    } else if (req.password) {
      connectConfig.password = req.password;
    }
    conn.connect(connectConfig);
  });
}

async function auditLocalHost(): Promise<SoftwareInventoryReport> {
  if (process.platform === 'win32') {
    const psScript = [
      '$os = Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,BuildNumber;',
      '$apps = @(Get-ItemProperty HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*, HKLM:\\Software\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Select-Object -First 600 DisplayName,DisplayVersion,Publisher,InstallDate);',
      '$fixes = @(Get-HotFix -ErrorAction SilentlyContinue | Select-Object -First 200 HotFixID,Description,InstalledOn);',
      '@{ os=$os; apps=$apps; fixes=$fixes } | ConvertTo-Json -Depth 3 -Compress',
    ].join(' ');
    const out = await runFixedCommand('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], 12_000);
    if (out.trim()) {
      return parseWindowsJsonReport(out, 'local');
    }
  }

  // Unix / Linux / macOS local audit via fixed binary args
  const osRelease = await runFixedCommand('cat', ['/etc/os-release'], 2000);
  const uname = await runFixedCommand('uname', ['-srm'], 2000);
  let osName: string | undefined;
  let osVersion: string | undefined;

  for (const line of osRelease.split(/\r?\n/)) {
    if (line.startsWith('PRETTY_NAME=')) osName = line.slice(12).replace(/^["']|["']$/g, '').trim();
    if (line.startsWith('VERSION_ID=')) osVersion = line.slice(11).replace(/^["']|["']$/g, '').trim();
  }
  if (!osName) {
    osName = `${os.type()} ${os.release()}`;
  }

  let pkgMgr = 'unknown';
  let packages: SoftwarePackage[] = [];
  const patches: SoftwarePatch[] = [];

  const dpkgOut = await runFixedCommand('dpkg-query', ['-W', '-f=${Package}\t${Version}\t${Architecture}\n'], 5000);
  if (dpkgOut) {
    pkgMgr = 'dpkg';
    for (const line of dpkgOut.split(/\r?\n/)) {
      if (!line.trim() || packages.length >= MAX_PACKAGES) continue;
      const [name, version, arch] = line.split('\t');
      if (name && version) {
        packages.push({
          name,
          version,
          architecture: arch || undefined,
          source: 'dpkg',
          licenseStatus: classifyLicense(name, undefined, 'dpkg'),
        });
      }
    }
  } else {
    const rpmOut = await runFixedCommand('rpm', ['-qa', '--qf', '%{NAME}\t%{VERSION}-%{RELEASE}\t%{ARCH}\n'], 5000);
    if (rpmOut) {
      pkgMgr = 'rpm';
      for (const line of rpmOut.split(/\r?\n/)) {
        if (!line.trim() || packages.length >= MAX_PACKAGES) continue;
        const [name, version, arch] = line.split('\t');
        if (name && version) {
          packages.push({
            name,
            version,
            architecture: arch || undefined,
            source: 'rpm',
            licenseStatus: classifyLicense(name, undefined, 'rpm'),
          });
        }
      }
    } else {
      const apkOut = await runFixedCommand('apk', ['info', '-v'], 4000);
      if (apkOut) {
        pkgMgr = 'apk';
        for (const line of apkOut.split(/\r?\n/)) {
          if (!line.trim() || packages.length >= MAX_PACKAGES) continue;
          const m = line.trim().match(/^(.+?)-(r?\d[\w.\-_]*)$/);
          if (m) {
            packages.push({
              name: m[1],
              version: m[2],
              source: 'apk',
              licenseStatus: classifyLicense(m[1], undefined, 'apk'),
            });
          }
        }
      } else {
        const brewOut = await runFixedCommand('brew', ['list', '--versions'], 5000);
        if (brewOut) {
          pkgMgr = 'homebrew';
          for (const line of brewOut.split(/\r?\n/)) {
            if (!line.trim() || packages.length >= MAX_PACKAGES) continue;
            const parts = line.trim().split(/\s+/);
            if (parts[0] && parts[1]) {
              packages.push({
                name: parts[0],
                version: parts[1],
                source: 'homebrew',
                licenseStatus: classifyLicense(parts[0], undefined, 'homebrew'),
              });
            }
          }
        }
      }
    }
  }

  return {
    auditedAt: new Date().toISOString(),
    protocol: 'local',
    osName,
    osVersion,
    kernelOrBuild: uname.trim() || os.release(),
    packageManager: pkgMgr,
    totalPackages: packages.length,
    installedPatchesCount: patches.length,
    pendingUpdatesCount: 0,
    complianceStatus: computeComplianceStatus(packages, 0),
    packages,
    patches,
    notes: packages.length === 0 ? 'No supported local package manager found in runtime container.' : undefined,
  };
}

function parseWindowsJsonReport(rawJson: string, protocol: 'winrm' | 'wmi' | 'local'): SoftwareInventoryReport {
  let parsed: {
    os?: { Caption?: string; Version?: string; BuildNumber?: string };
    apps?: Array<{ DisplayName?: string; DisplayVersion?: string; Publisher?: string; InstallDate?: string }>;
    fixes?: Array<{ HotFixID?: string; Description?: string; InstalledOn?: string | { DateTime?: string } }>;
  };
  try {
    parsed = JSON.parse(rawJson.trim());
  } catch {
    throw new Error('Failed to parse Windows software inventory payload.');
  }

  const packages: SoftwarePackage[] = (parsed.apps || [])
    .filter(a => a && a.DisplayName)
    .slice(0, MAX_PACKAGES)
    .map(a => {
      const name = String(a.DisplayName).trim();
      const publisher = a.Publisher ? String(a.Publisher).trim() : undefined;
      return {
        name,
        version: a.DisplayVersion ? String(a.DisplayVersion).trim() : 'Unknown',
        publisher,
        installDate: a.InstallDate ? String(a.InstallDate).trim() : undefined,
        source: protocol === 'winrm' ? 'WinRM/Registry' : 'WMI/Registry',
        licenseStatus: classifyLicense(name, publisher, 'windows'),
      };
    });

  const patches: SoftwarePatch[] = (parsed.fixes || [])
    .filter(f => f && f.HotFixID)
    .slice(0, MAX_PATCHES)
    .map(f => {
      const installedOn =
        typeof f.InstalledOn === 'string'
          ? f.InstalledOn
          : f.InstalledOn?.DateTime
          ? String(f.InstalledOn.DateTime)
          : undefined;
      return {
        id: String(f.HotFixID).trim(),
        description: f.Description ? String(f.Description).trim() : 'Security/OS Update',
        installedOn,
        status: 'installed',
      };
    });

  return {
    auditedAt: new Date().toISOString(),
    protocol,
    osName: parsed.os?.Caption?.trim() || 'Microsoft Windows',
    osVersion: parsed.os?.Version?.trim(),
    kernelOrBuild: parsed.os?.BuildNumber ? `Build ${parsed.os.BuildNumber}` : undefined,
    packageManager: 'Windows Registry / WMI',
    totalPackages: packages.length,
    installedPatchesCount: patches.length,
    pendingUpdatesCount: 0,
    complianceStatus: computeComplianceStatus(packages, 0),
    packages,
    patches,
  };
}

function sendWinrmSoap(
  ip: string,
  port: number,
  useTls: boolean,
  authHeader: string,
  soapXml: string,
  timeoutMs = 8000
): Promise<{ status: number; body: string; wwwAuthenticate?: string }> {
  return new Promise((resolve, reject) => {
    const client = useTls ? https : http;
    const req = client.request(
      {
        hostname: ip,
        port,
        path: '/wsman',
        method: 'POST',
        headers: {
          'Content-Type': 'application/soap+xml;charset=UTF-8',
          'Content-Length': Buffer.byteLength(soapXml, 'utf8'),
          Authorization: authHeader,
          'User-Agent': 'SeefScan/0.2',
        },
        timeout: timeoutMs,
        rejectUnauthorized: false,
      },
      res => {
        let data = '';
        res.on('data', chunk => {
          if (data.length < 2 * 1024 * 1024) {
            data += chunk.toString('utf8');
          }
        });
        res.on('end', () => {
          const wwwAuth = res.headers['www-authenticate'];
          resolve({
            status: res.statusCode || 0,
            body: data,
            wwwAuthenticate: Array.isArray(wwwAuth) ? wwwAuth[0] : wwwAuth,
          });
        });
      }
    );

    req.on('error', err => reject(new Error(`WinRM connection failed: ${err.message}`)));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('WinRM request timed out.'));
    });
    req.write(soapXml);
    req.end();
  });
}

async function auditViaWinrm(ip: string, req: SoftwareAuditRequest): Promise<SoftwareInventoryReport> {
  const useTls = req.useTls ?? req.port === 5986;
  const port = req.port ?? (useTls ? 5986 : 5985);
  const username = (req.username || '').trim();
  const password = req.password || '';
  const authHeader = `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`;
  const targetUrl = `${useTls ? 'https' : 'http'}://${ip}:${port}/wsman`;

  const psScript = [
    '$os = Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,BuildNumber;',
    '$apps = @(Get-ItemProperty HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*, HKLM:\\Software\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Select-Object -First 600 DisplayName,DisplayVersion,Publisher,InstallDate);',
    '$fixes = @(Get-HotFix -ErrorAction SilentlyContinue | Select-Object -First 200 HotFixID,Description,InstalledOn);',
    '@{ os=$os; apps=$apps; fixes=$fixes } | ConvertTo-Json -Depth 3 -Compress',
  ].join(' ');
  const encodedCmd = Buffer.from(psScript, 'utf16le').toString('base64');

  const createUuid = () => `uuid:${crypto.randomUUID()}`;
  const createShellXml = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:w="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd" xmlns:rsp="http://schemas.microsoft.com/wbem/wsman/1/windows/shell">
  <s:Header>
    <a:To>${sanitizeXmlText(targetUrl)}</a:To>
    <w:ResourceURI s:mustUnderstand="true">http://schemas.microsoft.com/wbem/wsman/1/windows/shell/cmd</w:ResourceURI>
    <a:ReplyTo><a:Address s:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2004/08/addressing/role/anonymous</a:Address></a:ReplyTo>
    <a:Action s:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2004/09/transfer/Create</a:Action>
    <w:MaxEnvelopeSize s:mustUnderstand="true">512000</w:MaxEnvelopeSize>
    <a:MessageID>${createUuid()}</a:MessageID>
    <w:OperationTimeout>PT15S</w:OperationTimeout>
  </s:Header>
  <s:Body>
    <rsp:Shell>
      <rsp:InputStreams>stdin</rsp:InputStreams>
      <rsp:OutputStreams>stdout stderr</rsp:OutputStreams>
    </rsp:Shell>
  </s:Body>
</s:Envelope>`;

  const shellRes = await sendWinrmSoap(ip, port, useTls, authHeader, createShellXml);
  if (shellRes.status === 401) {
    const authHint = shellRes.wwwAuthenticate ? ` (Server requires: ${shellRes.wwwAuthenticate})` : '';
    throw new Error(
      `WinRM authentication rejected (HTTP 401)${authHint}. Verify credentials or enable WinRM Basic/HTTPS on the target Windows host.`
    );
  }
  if (shellRes.status >= 400 || shellRes.status === 0) {
    throw new Error(`WinRM endpoint returned HTTP ${shellRes.status}.`);
  }

  const shellIdMatch = shellRes.body.match(/<[^>]*ShellId[^>]*>([^<]+)<\/[^>]*ShellId>/i);
  if (!shellIdMatch) {
    throw new Error('WinRM did not return a valid ShellId.');
  }
  const shellId = shellIdMatch[1].trim();

  try {
    const runCmdXml = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:w="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd" xmlns:rsp="http://schemas.microsoft.com/wbem/wsman/1/windows/shell">
  <s:Header>
    <a:To>${sanitizeXmlText(targetUrl)}</a:To>
    <w:ResourceURI s:mustUnderstand="true">http://schemas.microsoft.com/wbem/wsman/1/windows/shell/cmd</w:ResourceURI>
    <a:ReplyTo><a:Address s:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2004/08/addressing/role/anonymous</a:Address></a:ReplyTo>
    <a:Action s:mustUnderstand="true">http://schemas.microsoft.com/wbem/wsman/1/windows/shell/Command</a:Action>
    <w:MaxEnvelopeSize s:mustUnderstand="true">512000</w:MaxEnvelopeSize>
    <a:MessageID>${createUuid()}</a:MessageID>
    <w:SelectorSet><w:Selector Name="ShellId">${sanitizeXmlText(shellId)}</w:Selector></w:SelectorSet>
  </s:Header>
  <s:Body>
    <rsp:CommandLine>
      <rsp:Command>powershell.exe</rsp:Command>
      <rsp:Arguments>-NoProfile -NonInteractive -EncodedCommand ${encodedCmd}</rsp:Arguments>
    </rsp:CommandLine>
  </s:Body>
</s:Envelope>`;

    const cmdRes = await sendWinrmSoap(ip, port, useTls, authHeader, runCmdXml);
    const cmdIdMatch = cmdRes.body.match(/<[^>]*CommandId[^>]*>([^<]+)<\/[^>]*CommandId>/i);
    if (!cmdIdMatch) {
      throw new Error('WinRM did not return a CommandId.');
    }
    const commandId = cmdIdMatch[1].trim();

    let stdoutCombined = '';
    for (let i = 0; i < 6; i++) {
      const recvXml = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:w="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd" xmlns:rsp="http://schemas.microsoft.com/wbem/wsman/1/windows/shell">
  <s:Header>
    <a:To>${sanitizeXmlText(targetUrl)}</a:To>
    <w:ResourceURI s:mustUnderstand="true">http://schemas.microsoft.com/wbem/wsman/1/windows/shell/cmd</w:ResourceURI>
    <a:ReplyTo><a:Address s:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2004/08/addressing/role/anonymous</a:Address></a:ReplyTo>
    <a:Action s:mustUnderstand="true">http://schemas.microsoft.com/wbem/wsman/1/windows/shell/Receive</a:Action>
    <w:MaxEnvelopeSize s:mustUnderstand="true">512000</w:MaxEnvelopeSize>
    <a:MessageID>${createUuid()}</a:MessageID>
    <w:SelectorSet><w:Selector Name="ShellId">${sanitizeXmlText(shellId)}</w:Selector></w:SelectorSet>
  </s:Header>
  <s:Body>
    <rsp:Receive>
      <rsp:DesiredStream CommandId="${sanitizeXmlText(commandId)}">stdout stderr</rsp:DesiredStream>
    </rsp:Receive>
  </s:Body>
</s:Envelope>`;
      const recvRes = await sendWinrmSoap(ip, port, useTls, authHeader, recvXml);
      const streamRegex = /<[^>]*Stream[^>]*Name="stdout"[^>]*>([^<]*)<\/[^>]*Stream>/gi;
      let sm: RegExpExecArray | null;
      while ((sm = streamRegex.exec(recvRes.body)) !== null) {
        if (sm[1]) {
          stdoutCombined += Buffer.from(sm[1], 'base64').toString('utf8');
        }
      }
      if (/CommandState[^>]*State="http:\/\/schemas\.microsoft\.com\/wbem\/wsman\/1\/windows\/shell\/CommandState\/Done"/i.test(recvRes.body)) {
        break;
      }
    }

    if (!stdoutCombined.trim()) {
      throw new Error('WinRM executed successfully but returned no software output.');
    }

    return parseWindowsJsonReport(stdoutCombined, req.protocol === 'wmi' ? 'wmi' : 'winrm');
  } finally {
    const deleteShellXml = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:w="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd">
  <s:Header>
    <a:To>${sanitizeXmlText(targetUrl)}</a:To>
    <w:ResourceURI s:mustUnderstand="true">http://schemas.microsoft.com/wbem/wsman/1/windows/shell/cmd</w:ResourceURI>
    <a:ReplyTo><a:Address s:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2004/08/addressing/role/anonymous</a:Address></a:ReplyTo>
    <a:Action s:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2004/09/transfer/Delete</a:Action>
    <a:MessageID>${createUuid()}</a:MessageID>
    <w:SelectorSet><w:Selector Name="ShellId">${sanitizeXmlText(shellId)}</w:Selector></w:SelectorSet>
  </s:Header>
  <s:Body/>
</s:Envelope>`;
    await sendWinrmSoap(ip, port, useTls, authHeader, deleteShellXml).catch(() => undefined);
  }
}

export async function runDeviceSoftwareAudit(
  ip: string,
  req: SoftwareAuditRequest
): Promise<SoftwareInventoryReport> {
  validateAuditInput(ip, req);

  if (req.protocol === 'local') {
    return auditLocalHost();
  }
  if (req.protocol === 'ssh') {
    return auditViaSsh(ip, req);
  }
  return auditViaWinrm(ip, req);
}

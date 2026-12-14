import net from 'node:net';
import tls from 'node:tls';
import type { DeviceService, DeviceType, DiscoveryEvidence } from './types.ts';

export const BANNER_TIMEOUT_MS = 650;
export const BANNER_MAX_BYTES = 4096;
export const BANNER_CONCURRENCY = 6;

const TLS_PORTS = new Set([443, 8443, 5001, 631]);
const HTTP_PORTS = new Set([80, 8000, 8008, 8080, 5000, 9000, 443, 8443, 5001, 631]);

function cleanText(raw: string, maxLen = 140): string {
  return raw
    .replace(/[\x00-\x1f\x7f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function grabTcpBanner(
  ip: string,
  port: number,
  payloadToSend: string | null,
  timeoutMs = BANNER_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<string | null> {
  if (signal?.aborted) return Promise.resolve(null);
  return new Promise(resolve => {
    let settled = false;
    let buf = '';
    const socket = net.createConnection({ host: ip, port });

    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      socket.destroy();
      resolve(val);
    };

    const onAbort = () => finish(null);
    signal?.addEventListener('abort', onAbort, { once: true });
    socket.setTimeout(timeoutMs, () => finish(buf ? cleanText(buf) : null));
    socket.on('error', () => finish(null));

    socket.on('connect', () => {
      if (payloadToSend) {
        socket.write(payloadToSend);
      }
    });

    socket.on('data', chunk => {
      buf += chunk.toString('utf8');
      if (buf.length >= BANNER_MAX_BYTES || (!payloadToSend && buf.includes('\n'))) {
        finish(cleanText(buf));
      }
    });

    socket.on('end', () => finish(buf ? cleanText(buf) : null));
  });
}

interface HttpTlsInspectResult {
  serverHeader?: string;
  poweredBy?: string;
  authRealm?: string;
  title?: string;
  tlsSubject?: string;
  tlsIssuer?: string;
  tlsSan?: string;
  tlsProtocol?: string;
  tlsValidTo?: string;
}

function inspectHttpOrTls(
  ip: string,
  port: number,
  useTls: boolean,
  timeoutMs = BANNER_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<HttpTlsInspectResult | null> {
  if (signal?.aborted) return Promise.resolve(null);
  return new Promise(resolve => {
    let settled = false;
    let rawResp = '';
    const certMeta: Partial<HttpTlsInspectResult> = {};

    const sock = useTls
      ? tls.connect({ host: ip, port, rejectUnauthorized: false })
      : net.createConnection({ host: ip, port });

    const parseResult = (): HttpTlsInspectResult | null => {
      const result: HttpTlsInspectResult = { ...certMeta };
      if (rawResp) {
        const headerBlock = rawResp.split(/\r?\n\r?\n/)[0] || rawResp;
        const body = rawResp.slice(headerBlock.length);

        const serverMatch = headerBlock.match(/^Server:\s*(.+)$/im);
        if (serverMatch) result.serverHeader = cleanText(serverMatch[1], 90);

        const poweredMatch = headerBlock.match(/^X-Powered-By:\s*(.+)$/im);
        if (poweredMatch) result.poweredBy = cleanText(poweredMatch[1], 70);

        const authMatch = headerBlock.match(/^WWW-Authenticate:\s*(.+)$/im);
        if (authMatch) result.authRealm = cleanText(authMatch[1], 80);

        const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        if (titleMatch) {
          const t = cleanText(titleMatch[1], 90);
          if (t) result.title = t;
        }
      }

      if (
        !result.serverHeader &&
        !result.poweredBy &&
        !result.authRealm &&
        !result.title &&
        !result.tlsSubject &&
        !result.tlsProtocol
      ) {
        return null;
      }
      return result;
    };

    const finish = (emit: boolean) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      sock.destroy();
      resolve(emit ? parseResult() : null);
    };

    const onAbort = () => finish(false);
    signal?.addEventListener('abort', onAbort, { once: true });
    sock.setTimeout(timeoutMs, () => finish(Boolean(rawResp || certMeta.tlsSubject)));
    sock.on('error', () => finish(Boolean(certMeta.tlsSubject)));

    const sendHttp = () => {
      if (useTls && sock instanceof tls.TLSSocket) {
        try {
          certMeta.tlsProtocol = sock.getProtocol() || undefined;
          const cert = sock.getPeerCertificate(false);
          if (cert && Object.keys(cert).length > 0) {
            if (cert.subject?.CN) certMeta.tlsSubject = cleanText(String(cert.subject.CN), 80);
            if (cert.issuer?.O || cert.issuer?.CN) {
              certMeta.tlsIssuer = cleanText(String(cert.issuer.O || cert.issuer.CN), 80);
            }
            if (cert.subjectaltname) {
              certMeta.tlsSan = cleanText(
                String(cert.subjectaltname).replace(/DNS:|IP Address:/g, ''),
                90
              );
            }
            if (cert.valid_to) certMeta.tlsValidTo = cleanText(String(cert.valid_to), 40);
          }
        } catch {
          // ignore cert read errors
        }
      }
      sock.write(`GET / HTTP/1.1\r\nHost: ${ip}\r\nUser-Agent: SeefScan/0.2\r\nConnection: close\r\n\r\n`);
    };

    if (useTls) {
      sock.on('secureConnect', sendHttp);
    } else {
      sock.on('connect', sendHttp);
    }

    sock.on('data', chunk => {
      rawResp += chunk.toString('utf8');
      if (rawResp.length >= BANNER_MAX_BYTES) {
        finish(true);
      }
    });

    sock.on('end', () => finish(true));
  });
}

function inferFromBanners(banners: string[]): {
  makeHint?: string;
  osHint?: string;
  modelHint?: string;
  modelNumberHint?: string;
  firmwareHint?: string;
  deviceTypeHint?: DeviceType;
} {
  const raw = banners.join(' · ');
  const joined = raw.toLowerCase();
  let makeHint: string | undefined;
  let osHint: string | undefined;
  let modelHint: string | undefined;
  let modelNumberHint: string | undefined;
  let firmwareHint: string | undefined;
  let deviceTypeHint: DeviceType | undefined;

  if (joined.includes('ubuntu')) osHint = 'Ubuntu Linux';
  else if (joined.includes('debian')) osHint = 'Debian Linux';
  else if (joined.includes('alpine')) osHint = 'Alpine Linux';
  else if (joined.includes('freebsd')) osHint = 'FreeBSD';
  else if (joined.includes('openwrt')) {
    osHint = 'OpenWrt Linux';
    deviceTypeHint = 'Router';
  } else if (joined.includes('routeros') || joined.includes('mikrotik')) {
    makeHint = 'MikroTik';
    osHint = 'MikroTik RouterOS';
    deviceTypeHint = 'Network Device';
  } else if (joined.includes('dropbear')) {
    osHint = 'Embedded Linux (Dropbear)';
  } else if (joined.includes('windows') || joined.includes('microsoft-iis')) {
    osHint = 'Windows';
  } else if (joined.includes('openssh') && joined.includes('apple')) {
    makeHint = 'Apple, Inc.';
    osHint = 'macOS';
  }

  // Router / Switch / Firewall / AP Model Extraction
  const asusModel = raw.match(/\b(RT-[A-Z0-9-]+|ZenWiFi\s*[A-Z0-9-]+|GT-[A-Z0-9-]+)\b/i);
  const tplinkModel = raw.match(/\b(Archer\s*[A-Z0-9-]+|Deco\s*[A-Z0-9-]+|TL-[A-Z0-9-]+|Omada\s*[A-Z0-9-]+)\b/i);
  const netgearModel = raw.match(/\b(R[A-Z]{1,2}\d{3,4}[A-Z0-9]*|Orbi\s*[A-Z0-9-]+|Nighthawk\s*[A-Z0-9-]+|GS\d{3}[A-Z0-9]*)\b/i);
  const hpPrinterModel = raw.match(/\b(HP\s*(?:LaserJet|OfficeJet|DeskJet|ENVY|Color\s+LaserJet)[^"·\r\n]{1,36})/i);
  const brotherModel = raw.match(/\b((?:Brother\s+)?(?:MFC|HL|DCP)-[A-Z0-9-]+)\b/i);
  const synologyModel = raw.match(/\b(DS\d{3,4}[a-z+]*|RS\d{3,4}[a-z+]*)\b/i);

  if (joined.includes('unifi') || joined.includes('ubnt') || joined.includes('edgeos') || joined.includes('edgerouter')) {
    makeHint = 'Ubiquiti Inc.';
    modelHint = joined.includes('edgerouter')
      ? 'Ubiquiti EdgeRouter'
      : joined.includes('udm')
      ? 'Ubiquiti UniFi Dream Machine'
      : 'Ubiquiti UniFi';
    deviceTypeHint = 'Network Device';
  } else if (asusModel) {
    makeHint = 'ASUSTek Computer Inc.';
    modelHint = `ASUS ${asusModel[1]}`;
    modelNumberHint = asusModel[1];
    deviceTypeHint = 'Router';
  } else if (tplinkModel) {
    makeHint = 'TP-Link Technologies';
    modelHint = `TP-Link ${tplinkModel[1]}`;
    modelNumberHint = tplinkModel[1];
    deviceTypeHint = 'Router';
  } else if (netgearModel) {
    makeHint = 'Netgear Inc.';
    modelHint = `Netgear ${netgearModel[1]}`;
    modelNumberHint = netgearModel[1];
    deviceTypeHint = 'Network Device';
  } else if (joined.includes('synology') || joined.includes('diskstation')) {
    makeHint = 'Synology Inc.';
    modelHint = synologyModel ? `Synology ${synologyModel[1]}` : 'Synology DiskStation NAS';
    modelNumberHint = synologyModel?.[1];
    firmwareHint = 'Synology DSM';
    deviceTypeHint = 'Server';
  } else if (joined.includes('qnap') || joined.includes('qts')) {
    makeHint = 'QNAP Systems, Inc.';
    modelHint = 'QNAP Turbo NAS';
    firmwareHint = 'QNAP QTS';
    deviceTypeHint = 'Server';
  } else if (joined.includes('truenas') || joined.includes('freenas')) {
    modelHint = 'TrueNAS Storage Server';
    osHint = osHint || 'TrueNAS';
    deviceTypeHint = 'Server';
  } else if (joined.includes('proxmox')) {
    modelHint = 'Proxmox VE Host';
    osHint = osHint || 'Proxmox VE (Debian)';
    deviceTypeHint = 'Server';
  } else if (joined.includes('esxi') || joined.includes('vmware')) {
    makeHint = 'VMware';
    modelHint = 'VMware ESXi Host';
    osHint = osHint || 'VMware ESXi';
    deviceTypeHint = 'Server';
  } else if (joined.includes('idrac') || joined.includes('poweredge')) {
    makeHint = 'Dell Inc.';
    modelHint = joined.includes('idrac') ? 'Dell PowerEdge (iDRAC)' : 'Dell PowerEdge Server';
    deviceTypeHint = 'Server';
  } else if (joined.includes('ilo ') || joined.includes('integrated lights-out') || joined.includes('proliant')) {
    makeHint = 'Hewlett Packard Enterprise';
    modelHint = 'HPE ProLiant (iLO)';
    deviceTypeHint = 'Server';
  } else if (joined.includes('pfsense')) {
    makeHint = 'Netgate';
    modelHint = 'pfSense Firewall';
    deviceTypeHint = 'Router';
  } else if (joined.includes('opnsense')) {
    modelHint = 'OPNsense Firewall';
    deviceTypeHint = 'Router';
  } else if (joined.includes('fortigate') || joined.includes('fortinet')) {
    makeHint = 'Fortinet, Inc.';
    modelHint = 'Fortinet FortiGate';
    deviceTypeHint = 'Router';
  } else if (joined.includes('home assistant')) {
    modelHint = 'Home Assistant Hub';
    deviceTypeHint = 'IoT';
  } else if (joined.includes('pi-hole')) {
    modelHint = 'Pi-hole DNS Server';
    deviceTypeHint = 'Server';
  } else if (hpPrinterModel) {
    makeHint = 'HP Inc.';
    modelHint = hpPrinterModel[1].trim();
    deviceTypeHint = 'Printer';
  } else if (brotherModel) {
    makeHint = 'Brother Industries, Ltd.';
    modelHint = brotherModel[1].startsWith('Brother') ? brotherModel[1] : `Brother ${brotherModel[1]}`;
    modelNumberHint = brotherModel[1];
    deviceTypeHint = 'Printer';
  } else if (joined.includes('hikvision') || joined.includes('reolink') || joined.includes('amcrest') || joined.includes('dahua') || joined.includes('axis') || joined.includes('rtsp')) {
    if (joined.includes('hikvision')) { makeHint = 'Hikvision'; modelHint = 'Hikvision IP Camera'; }
    else if (joined.includes('reolink')) { makeHint = 'Reolink'; modelHint = 'Reolink IP Camera'; }
    else if (joined.includes('dahua')) { makeHint = 'Dahua'; modelHint = 'Dahua IP Camera'; }
    else if (joined.includes('axis')) { makeHint = 'Axis Communications'; modelHint = 'Axis Network Camera'; }
    deviceTypeHint = 'Camera';
  } else if (joined.includes('cups') || joined.includes('laserjet') || joined.includes('brother') || joined.includes('epson')) {
    deviceTypeHint = 'Printer';
  }

  return { makeHint, osHint, modelHint, modelNumberHint, firmwareHint, deviceTypeHint };
}

export async function grabServiceBanners(
  ip: string,
  openServices: DeviceService[],
  signal?: AbortSignal
): Promise<{
  services: DeviceService[];
  evidence: DiscoveryEvidence[];
  makeHint?: string;
  osHint?: string;
  modelHint?: string;
  modelNumberHint?: string;
  firmwareHint?: string;
  deviceTypeHint?: DeviceType;
}> {
  if (openServices.length === 0 || signal?.aborted) {
    return { services: openServices, evidence: [] };
  }

  const now = new Date().toISOString();
  const evidence: DiscoveryEvidence[] = [];
  const collectedStrings: string[] = [];
  const enrichedServices = openServices.map(s => ({ ...s }));

  // Bound banner inspection to avoid excessive sockets
  const targets = enrichedServices.filter(s => s.status === 'Open').slice(0, BANNER_CONCURRENCY);

  await Promise.all(
    targets.map(async svc => {
      if (signal?.aborted) return;

      if (svc.port === 22) {
        const sshLine = await grabTcpBanner(ip, 22, null, BANNER_TIMEOUT_MS, signal);
        if (sshLine) {
          svc.banner = sshLine.slice(0, 120);
          collectedStrings.push(sshLine);
          evidence.push({
            source: 'SSH',
            ip,
            key: 'ssh_banner',
            value: sshLine.slice(0, 120),
            observedAt: now,
          });
        }
        return;
      }

      if (svc.port === 21 || svc.port === 23) {
        const greeting = await grabTcpBanner(ip, svc.port, null, BANNER_TIMEOUT_MS, signal);
        if (greeting) {
          svc.banner = greeting.slice(0, 120);
          collectedStrings.push(greeting);
          evidence.push({
            source: 'Banner',
            ip,
            key: `port_${svc.port}_banner`,
            value: greeting.slice(0, 120),
            observedAt: now,
          });
        }
        return;
      }

      if (svc.port === 554) {
        const rtsp = await grabTcpBanner(
          ip,
          554,
          'OPTIONS * RTSP/1.0\r\nCSeq: 1\r\n\r\n',
          BANNER_TIMEOUT_MS,
          signal
        );
        if (rtsp) {
          const serverMatch = rtsp.match(/Server:\s*([^;\r\n]+)/i);
          const summary = serverMatch ? cleanText(serverMatch[1], 100) : rtsp.split(' ')[0] || rtsp;
          svc.banner = summary;
          collectedStrings.push(rtsp);
          evidence.push({
            source: 'Banner',
            ip,
            key: 'rtsp_banner',
            value: summary,
            observedAt: now,
          });
        }
        return;
      }

      if (HTTP_PORTS.has(svc.port)) {
        const useTls = TLS_PORTS.has(svc.port);
        const info = await inspectHttpOrTls(ip, svc.port, useTls, BANNER_TIMEOUT_MS, signal);
        if (!info) return;

        const parts: string[] = [];
        if (info.serverHeader) parts.push(info.serverHeader);
        if (info.title) parts.push(`"${info.title}"`);
        if (!parts.length && info.tlsSubject) parts.push(`CN=${info.tlsSubject}`);
        if (parts.length > 0) {
          svc.banner = parts.join(' · ').slice(0, 130);
        }

        if (info.serverHeader) {
          collectedStrings.push(info.serverHeader);
          evidence.push({
            source: 'HTTP',
            ip,
            key: `http_${svc.port}_server`,
            value: info.serverHeader,
            observedAt: now,
          });
        }
        if (info.title) {
          collectedStrings.push(info.title);
          evidence.push({
            source: 'HTTP',
            ip,
            key: `http_${svc.port}_title`,
            value: info.title,
            observedAt: now,
          });
        }
        if (info.poweredBy) {
          collectedStrings.push(info.poweredBy);
          evidence.push({
            source: 'HTTP',
            ip,
            key: `http_${svc.port}_powered`,
            value: info.poweredBy,
            observedAt: now,
          });
        }
        if (info.authRealm) {
          collectedStrings.push(info.authRealm);
          evidence.push({
            source: 'HTTP',
            ip,
            key: `http_${svc.port}_realm`,
            value: info.authRealm,
            observedAt: now,
          });
        }
        if (info.tlsSubject || info.tlsIssuer || info.tlsProtocol) {
          const tlsDesc = [
            info.tlsSubject ? `CN=${info.tlsSubject}` : '',
            info.tlsIssuer ? `Issuer=${info.tlsIssuer}` : '',
            info.tlsProtocol || '',
          ]
            .filter(Boolean)
            .join(' · ');
          collectedStrings.push(tlsDesc);
          evidence.push({
            source: 'TLS',
            ip,
            key: `tls_${svc.port}_cert`,
            value: tlsDesc,
            observedAt: now,
          });
          if (info.tlsSan) {
            evidence.push({
              source: 'TLS',
              ip,
              key: `tls_${svc.port}_san`,
              value: info.tlsSan,
              observedAt: now,
            });
          }
        }
      }
    })
  );

  const inferred = inferFromBanners(collectedStrings);
  return {
    services: enrichedServices,
    evidence,
    ...inferred,
  };
}

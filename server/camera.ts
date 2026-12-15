import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import type { DiscoveryEvidence } from './types.ts';

export interface CameraDetails {
  make?: string;
  model?: string;
  modelNumber?: string;
  serialNumber?: string;
  firmware?: string;
  evidence: DiscoveryEvidence[];
}

/**
 * Advanced Agentless IP Camera & CCTV Detection Module (Hikvision ISAPI, ONVIF, RTSP, HTTP Banners, WS-Discovery).
 */
async function httpRequest(
  ip: string,
  port: number,
  path: string,
  timeoutMs = 700
): Promise<{ status?: number; headers?: Record<string, string>; body?: string }> {
  return new Promise(resolve => {
    const isTls = port === 443 || port === 8443;
    const client = isTls ? https : http;
    const req = client.request(
      {
        hostname: ip,
        port,
        path,
        method: 'GET',
        headers: {
          'User-Agent': 'SeefScan/0.2 (CCTV Inspector)',
          Accept: '*/*',
        },
        timeout: timeoutMs,
        rejectUnauthorized: false,
      },
      res => {
        let data = '';
        res.on('data', chunk => {
          data += chunk.toString('utf8');
          if (data.length > 16384) res.destroy();
        });
        res.on('end', () => {
          const rawHeaders: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) {
            if (typeof v === 'string') rawHeaders[k.toLowerCase()] = v;
            else if (Array.isArray(v)) rawHeaders[k.toLowerCase()] = v[0];
          }
          resolve({ status: res.statusCode, headers: rawHeaders, body: data });
        });
      }
    );

    req.on('error', () => resolve({}));
    req.on('timeout', () => {
      req.destroy();
      resolve({});
    });
    req.end();
  });
}

export async function probeCameraDeviceDetails(
  ip: string,
  openPorts: Array<{ port: number; service: string }>,
  timeoutMs = 800,
  signal?: AbortSignal
): Promise<CameraDetails> {
  if (signal?.aborted) return { evidence: [] };

  const now = new Date().toISOString();
  const evidence: DiscoveryEvidence[] = [];
  let make: string | undefined;
  let model: string | undefined;
  let modelNumber: string | undefined;
  let serialNumber: string | undefined;
  let firmware: string | undefined;

  // Ports to inspect for cameras (default include 80, 8000, 8899, 554, 443, 8080, 5000)
  const probePorts = new Set([80, 8000, 8899, 554, 443, 8080, 5000]);
  for (const p of openPorts) probePorts.add(p.port);

  const tasks: Array<Promise<void>> = [];

  // 1. Hikvision ISAPI Probe (`/ISAPI/System/deviceInfo`)
  for (const port of [80, 8000, 8899, 8080, 443]) {
    if (!probePorts.has(port)) continue;
    tasks.push(
      (async () => {
        const res = await httpRequest(ip, port, '/ISAPI/System/deviceInfo', timeoutMs);
        if (res.body && (res.body.includes('DeviceInfo') || res.body.includes('Hikvision') || res.body.includes('model'))) {
          const getXml = (xml: string, tag: string) => {
            const m = xml.match(new RegExp(`<([^>]*:)?${tag}[^>]*>([\\s\\S]*?)</([^>]*:)?${tag}>`, 'i'));
            return m ? m[2].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : undefined;
          };

          const mfr = getXml(res.body, 'manufacturer') || 'Hikvision';
          const mdl = getXml(res.body, 'model');
          const ser = getXml(res.body, 'serialNumber');
          const fw = getXml(res.body, 'firmwareVersion');
          const devName = getXml(res.body, 'deviceName');

          if (mfr) { make = mfr; evidence.push({ source: 'HTTP', ip, key: 'hikvision_make', value: mfr, observedAt: now }); }
          if (mdl) { model = mdl; evidence.push({ source: 'HTTP', ip, key: 'hikvision_model', value: mdl, observedAt: now }); }
          if (ser) { serialNumber = ser; evidence.push({ source: 'HTTP', ip, key: 'hikvision_serial', value: ser, observedAt: now }); }
          if (fw) { firmware = fw; evidence.push({ source: 'HTTP', ip, key: 'hikvision_firmware', value: fw, observedAt: now }); }
          if (devName && !model) { model = devName; }
        }
      })()
    );
  }

  // 2. ONVIF SOAP GetDeviceInformation on HTTP ports
  for (const port of [80, 8000, 8899, 8080, 5000]) {
    if (!probePorts.has(port)) continue;
    tasks.push(
      new Promise<void>(resolve => {
        let data = '';
        const socket = net.createConnection({ host: ip, port });
        const timer = setTimeout(() => {
          socket.destroy();
          resolve();
        }, timeoutMs);

        socket.on('error', () => {
          clearTimeout(timer);
          resolve();
        });

        socket.on('connect', () => {
          const soapBody =
            '<?xml version="1.0" encoding="utf-8"?>\r\n' +
            '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:tds="http://www.onvif.org/ver10/device/wsdl">\r\n' +
            '  <soap:Body><tds:GetDeviceInformation/></soap:Body>\r\n' +
            '</soap:Envelope>';

          const req =
            `POST /onvif/device_service HTTP/1.1\r\n` +
            `Host: ${ip}:${port}\r\n` +
            `Content-Type: application/soap+xml; charset=utf-8\r\n` +
            `Content-Length: ${Buffer.byteLength(soapBody)}\r\n` +
            `User-Agent: SeefScan/0.2\r\n` +
            `Connection: close\r\n\r\n` +
            soapBody;

          socket.write(req);
        });

        socket.on('data', chunk => {
          data += chunk.toString('utf8');
          if (data.includes('GetDeviceInformationResponse') || data.length >= 12288) {
            clearTimeout(timer);
            socket.destroy();

            const getTag = (xml: string, tag: string) => {
              const m = xml.match(new RegExp(`<([^>]*:)?${tag}[^>]*>([\\s\\S]*?)</([^>]*:)?${tag}>`, 'i'));
              return m ? m[2].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : undefined;
            };

            const mfr = getTag(data, 'Manufacturer');
            const mdl = getTag(data, 'Model');
            const mdlNum = getTag(data, 'ModelNumber');
            const ser = getTag(data, 'SerialNumber');
            const fw = getTag(data, 'FirmwareVersion');

            if (mfr) { make = mfr; evidence.push({ source: 'HTTP', ip, key: 'onvif_manufacturer', value: mfr, observedAt: now }); }
            if (mdl) { model = mdl; evidence.push({ source: 'HTTP', ip, key: 'onvif_model', value: mdl, observedAt: now }); }
            if (mdlNum) { modelNumber = mdlNum; evidence.push({ source: 'HTTP', ip, key: 'onvif_model_number', value: mdlNum, observedAt: now }); }
            if (ser) { serialNumber = ser; evidence.push({ source: 'HTTP', ip, key: 'onvif_serial', value: ser, observedAt: now }); }
            if (fw) { firmware = fw; evidence.push({ source: 'HTTP', ip, key: 'onvif_firmware', value: fw, observedAt: now }); }

            resolve();
          }
        });
      })
    );
  }

  // 3. RTSP OPTIONS probe on port 554
  if (probePorts.has(554)) {
    tasks.push(
      new Promise<void>(resolve => {
        let buf = '';
        const socket = net.createConnection({ host: ip, port: 554 });
        const timer = setTimeout(() => {
          socket.destroy();
          resolve();
        }, timeoutMs);

        socket.on('error', () => {
          clearTimeout(timer);
          resolve();
        });

        socket.on('connect', () => {
          socket.write('OPTIONS * RTSP/1.0\r\nCSeq: 1\r\nUser-Agent: SeefScan/0.2\r\n\r\n');
        });

        socket.on('data', chunk => {
          buf += chunk.toString('utf8');
          if (buf.includes('\n') || buf.length >= 1024) {
            clearTimeout(timer);
            socket.destroy();

            const serverMatch = buf.match(/Server:\s*([^\r\n]+)/i);
            if (serverMatch) {
              const val = serverMatch[1].trim();
              evidence.push({ source: 'HTTP', ip, key: 'rtsp_server', value: val, observedAt: now });
              const lower = val.toLowerCase();
              if (lower.includes('hikvision')) { make = make || 'Hikvision'; if (!model) model = val; }
              else if (lower.includes('dahua')) { make = make || 'Dahua'; if (!model) model = val; }
              else if (lower.includes('axis')) { make = make || 'Axis Communications'; if (!model) model = val; }
              else if (lower.includes('reolink')) { make = make || 'Reolink'; if (!model) model = val; }
              else if (lower.includes('live555') || lower.includes('rtsp')) {
                if (!model) model = `IP Camera (${val.split(' ')[0]})`;
              }
            }
            resolve();
          }
        });
      })
    );
  }

  // 4. HTTP Root / Server Header Inspection on ports 80, 8000, 8899, 8080
  for (const port of [80, 8000, 8899, 8080]) {
    if (!probePorts.has(port)) continue;
    tasks.push(
      (async () => {
        const res = await httpRequest(ip, port, '/', timeoutMs);
        if (res.headers) {
          const serverHeader = res.headers['server'] || '';
          const wwwAuth = res.headers['www-authenticate'] || '';
          const combined = `${serverHeader} ${wwwAuth}`.toLowerCase();

          if (combined.includes('hikvision') || combined.includes('dht') || combined.includes('realm="hikvision')) {
            make = make || 'Hikvision';
            if (!model) model = 'Hikvision IP Camera';
          } else if (combined.includes('dahua')) {
            make = make || 'Dahua';
            if (!model) model = 'Dahua IP Camera';
          } else if (combined.includes('axis')) {
            make = make || 'Axis Communications';
          }

          if (res.body) {
            const titleMatch = res.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            if (titleMatch) {
              const title = titleMatch[1].trim();
              evidence.push({ source: 'HTTP', ip, key: 'web_title', value: title, observedAt: now });
              const tLower = title.toLowerCase();
              if (tLower.includes('hikvision') || tLower.includes('netcamera') || tLower.includes('ip camera')) {
                make = make || 'Hikvision';
                if (!model && tLower.length < 50) model = title;
              }
            }
          }
        }
      })()
    );
  }

  await Promise.all(tasks);

  // Fallback heuristics if ports 80/8000/554 didn't yield make/model but camera ports (like 8000 or 554) were open
  if (!make && openPorts.some(p => p.port === 8000 || p.port === 554 || p.port === 8899)) {
    make = 'Hikvision / Generic IP Camera';
    model = model || 'IP Security Camera';
  }

  return {
    make,
    model,
    modelNumber,
    serialNumber,
    firmware,
    evidence,
  };
}

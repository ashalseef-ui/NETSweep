import net from 'node:net';
import type { DiscoveryEvidence } from './types.ts';

/**
 * Enhanced Bounded Camera Probe for Hikvision, Dahua, Axis, Reolink & ONVIF devices.
 * Queries:
 * 1. Hikvision ISAPI (/ISAPI/System/deviceInfo)
 * 2. ONVIF GetDeviceInformation SOAP XML request (/onvif/device_service)
 * 3. RTSP OPTIONS probe (port 554)
 * 4. HTTP Server Header & Title probe (ports 80, 8000, 8899, 443)
 */
export async function probeCameraDeviceDetails(
  ip: string,
  openPorts: Array<{ port: number; service: string }>,
  timeoutMs = 800,
  signal?: AbortSignal,
  isLikelyCamera = false
): Promise<{
  make?: string;
  model?: string;
  modelNumber?: string;
  serialNumber?: string;
  firmware?: string;
  evidence: DiscoveryEvidence[];
}> {
  if (signal?.aborted) return { evidence: [] };

  const now = new Date().toISOString();
  const evidence: DiscoveryEvidence[] = [];
  let make: string | undefined;
  let model: string | undefined;
  let modelNumber: string | undefined;
  let serialNumber: string | undefined;
  let firmware: string | undefined;

  // Only probe ports that were confirmed open, or standard camera ports if OUI/hostname/SSDP indicates a camera
  const detectedPorts = new Set(openPorts.map(p => p.port));
  const hasRtsp = detectedPorts.has(554) || isLikelyCamera;
  const openHttpPorts = Array.from(detectedPorts).filter(p => [80, 8000, 8899, 5000, 8080].includes(p));
  const httpCandidatePorts =
    openHttpPorts.length > 0
      ? openHttpPorts
      : isLikelyCamera
      ? [80, 8000]
      : [];

  if (!hasRtsp && httpCandidatePorts.length === 0) {
    return { evidence: [] };
  }

  const tasks: Array<Promise<void>> = [];

  // 1. RTSP OPTIONS probe on port 554
  if (hasRtsp) {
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
              if (lower.includes('hikvision')) { make = 'Hikvision'; model = val; }
              else if (lower.includes('dahua')) { make = 'Dahua'; model = val; }
              else if (lower.includes('axis')) { make = 'Axis Communications'; model = val; }
              else if (lower.includes('reolink')) { make = 'Reolink'; model = val; }
              else if (lower.includes('rtsp') || lower.includes('live555')) {
                model = `IP Camera (${val.split(' ')[0]})`;
              }
            }
            resolve();
          }
        });
      })
    );
  }

  // 2. Hikvision ISAPI & ONVIF Probes on HTTP ports (80, 8000, etc.)
  for (const port of httpCandidatePorts) {
    // A. Hikvision ISAPI Probe (/ISAPI/System/deviceInfo)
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
          const req =
            `GET /ISAPI/System/deviceInfo HTTP/1.1\r\n` +
            `Host: ${ip}:${port}\r\n` +
            `Accept: application/xml, text/xml, */*\r\n` +
            `User-Agent: SeefScan/0.2\r\n` +
            `Connection: close\r\n\r\n`;
          socket.write(req);
        });

        socket.on('data', chunk => {
          data += chunk.toString('utf8');
          if (data.includes('DeviceInfo') || data.includes('model') || data.length >= 8192) {
            clearTimeout(timer);
            socket.destroy();

            const getTag = (xml: string, tag: string) => {
              const m = xml.match(new RegExp(`<([^>]*:)?${tag}[^>]*>([\\s\\S]*?)</([^>]*:)?${tag}>`, 'i'));
              return m ? m[2].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : undefined;
            };

            const mfr = getTag(data, 'manufacturer') || getTag(data, 'Manufacturer');
            const mdl = getTag(data, 'model') || getTag(data, 'Model');
            const mdlNum = getTag(data, 'modelNumber') || getTag(data, 'ModelNumber');
            const ser = getTag(data, 'serialNumber') || getTag(data, 'SerialNumber');
            const fw = getTag(data, 'firmwareVersion') || getTag(data, 'FirmwareVersion');

            if (data.toLowerCase().includes('hikvision') || mfr?.toLowerCase().includes('hikvision')) {
              make = 'Hikvision';
            }
            if (mfr) { evidence.push({ source: 'HTTP', ip, key: 'isapi_manufacturer', value: mfr, observedAt: now }); }
            if (mdl) { model = mdl; evidence.push({ source: 'HTTP', ip, key: 'isapi_model', value: mdl, observedAt: now }); }
            if (mdlNum) { modelNumber = mdlNum; evidence.push({ source: 'HTTP', ip, key: 'isapi_model_number', value: mdlNum, observedAt: now }); }
            if (ser) { serialNumber = ser; evidence.push({ source: 'HTTP', ip, key: 'isapi_serial', value: ser, observedAt: now }); }
            if (fw) { firmware = fw; evidence.push({ source: 'HTTP', ip, key: 'isapi_firmware', value: fw, observedAt: now }); }

            resolve();
          }
        });
      })
    );

    // B. ONVIF GetDeviceInformation SOAP XML probe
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
          if (data.includes('GetDeviceInformationResponse') || data.length >= 8192) {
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

    // C. Standard HTTP Root Probe for Server headers / titles (detect Hikvision web server)
    tasks.push(
      new Promise<void>(resolve => {
        let raw = '';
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
          socket.write(`GET / HTTP/1.1\r\nHost: ${ip}\r\nUser-Agent: SeefScan/0.2\r\nConnection: close\r\n\r\n`);
        });

        socket.on('data', chunk => {
          raw += chunk.toString('utf8');
          if (raw.includes('\r\n\r\n') || raw.length >= 4096) {
            clearTimeout(timer);
            socket.destroy();

            const headerBlock = raw.split(/\r?\n\r?\n/)[0] || raw;
            const body = raw.slice(headerBlock.length);

            const serverMatch = headerBlock.match(/^Server:\s*(.+)$/im);
            if (serverMatch) {
              const srv = serverMatch[1].trim();
              evidence.push({ source: 'HTTP', ip, key: `http_${port}_server`, value: srv, observedAt: now });
              const lowerSrv = srv.toLowerCase();
              if (lowerSrv.includes('hikvision') || lowerSrv.includes('hikvision-webs')) {
                make = 'Hikvision';
                model = model || 'Hikvision IP Camera';
              }
            }

            const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            if (titleMatch) {
              const title = titleMatch[1].trim();
              evidence.push({ source: 'HTTP', ip, key: `http_${port}_title`, value: title, observedAt: now });
              const lowerTitle = title.toLowerCase();
              if (lowerTitle.includes('hikvision') || lowerTitle.includes('netcamera') || lowerTitle.includes('ip camera')) {
                make = make || 'Hikvision';
                model = model || title;
              }
            }

            resolve();
          }
        });
      })
    );
  }

  await Promise.all(tasks);

  // Fallback heuristics for Hikvision if make was detected but model is missing
  if (make === 'Hikvision' && !model) {
    model = 'Hikvision IP Camera / DVR / NVR';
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

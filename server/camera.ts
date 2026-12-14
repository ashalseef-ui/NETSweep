import net from 'node:net';
import type { DiscoveryEvidence } from './types.ts';

/**
 * Bounded ONVIF & RTSP Camera Probe.
 * Queries ONVIF device service (usually port 80 or 8000/8899) with a GetDeviceInformation SOAP XML request,
 * and grabs RTSP server headers on port 554.
 */
export async function probeCameraDeviceDetails(
  ip: string,
  openPorts: Array<{ port: number; service: string }>,
  timeoutMs = 600,
  signal?: AbortSignal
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

  const hasHttp = openPorts.some(p => [80, 8000, 8899, 5000].includes(p.port));
  const hasRtsp = openPorts.some(p => p.port === 554);

  const tasks: Array<Promise<void>> = [];

  // 1. RTSP Banner & Server Header probe on port 554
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

  // 2. ONVIF GetDeviceInformation SOAP XML probe on HTTP ports (80, 8000, 8899)
  if (hasHttp) {
    const candidatePorts = openPorts.filter(p => [80, 8000, 8899, 5000].includes(p.port)).map(p => p.port);
    if (candidatePorts.length === 0) candidatePorts.push(80);

    for (const port of candidatePorts) {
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
    }
  }

  await Promise.all(tasks);

  return {
    make,
    model,
    modelNumber,
    serialNumber,
    firmware,
    evidence,
  };
}

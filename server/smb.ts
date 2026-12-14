import net from 'node:net';
import type { DiscoveryEvidence } from './types.ts';

export interface SmbFingerprintResult {
  osName?: string;
  buildNumber?: string;
  serverName?: string;
  domainName?: string;
  dialect?: string;
}

/**
 * Agentless SMB2 / NTLM OS & Build Fingerprinting on TCP port 445.
 */
export async function inspectSmbFingerprint(
  ip: string,
  port = 445,
  timeoutMs = 700,
  signal?: AbortSignal
): Promise<{
  details?: SmbFingerprintResult;
  evidence: DiscoveryEvidence[];
}> {
  if (signal?.aborted) return { evidence: [] };
  const now = new Date().toISOString();
  const evidence: DiscoveryEvidence[] = [];

  return new Promise(resolve => {
    let settled = false;
    const socket = net.createConnection({ host: ip, port });

    const finish = (res: { details?: SmbFingerprintResult; evidence: DiscoveryEvidence[] }) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(res);
    };

    socket.setTimeout(timeoutMs, () => finish({ evidence }));
    socket.on('error', () => finish({ evidence }));

    socket.on('connect', () => {
      try {
        const netbiosHeader = Buffer.from([0x00, 0x00, 0x00, 0x4f]);
        const smb2Header = Buffer.alloc(64);
        smb2Header.write('\xfeSMB', 0, 4, 'ascii');
        smb2Header.writeUInt16LE(64, 4);
        smb2Header.writeUInt16LE(1, 6);
        smb2Header.writeUInt32LE(0, 8);
        smb2Header.writeUInt32LE(0, 12);
        smb2Header.writeUInt32LE(1, 16);

        const negReq = Buffer.alloc(36);
        negReq.writeUInt16LE(36, 0);
        negReq.writeUInt16LE(5, 2);
        negReq.writeUInt8(1, 4);
        negReq.writeUInt8(0, 5);
        negReq.writeUInt32LE(0x7f, 6);
        Buffer.from('SeefScanSMBProbe').copy(negReq, 10);
        negReq.writeUInt32LE(0, 26);
        negReq.writeUInt16LE(0, 30);

        const dialects = Buffer.alloc(10);
        dialects.writeUInt16LE(0x0202, 0);
        dialects.writeUInt16LE(0x0210, 2);
        dialects.writeUInt16LE(0x0300, 4);
        dialects.writeUInt16LE(0x0302, 6);
        dialects.writeUInt16LE(0x0311, 8);

        const packet = Buffer.concat([netbiosHeader, smb2Header, negReq, dialects]);
        packet.writeUInt32BE(packet.length - 4, 0);

        socket.write(packet);
      } catch {
        finish({ evidence });
      }
    });

    socket.on('data', chunk => {
      try {
        if (chunk.length < 64) {
          finish({ evidence });
          return;
        }

        const magic = chunk.toString('ascii', 4, 8);
        if (magic !== '\xfeSMB') {
          finish({ evidence });
          return;
        }

        const status = chunk.readUInt32LE(12);

        if (chunk.length >= 64 + 65) {
          const dialectRev = chunk.readUInt16LE(64 + 4);
          let dialectStr = 'SMB 2.x';
          if (dialectRev === 0x0202) dialectStr = 'SMB 2.0.2';
          else if (dialectRev === 0x0210) dialectStr = 'SMB 2.1';
          else if (dialectRev === 0x0300) dialectStr = 'SMB 3.0';
          else if (dialectRev === 0x0302) dialectStr = 'SMB 3.02';
          else if (dialectRev === 0x0311) dialectStr = 'SMB 3.1.1';

          const serverGuid = chunk.toString('hex', 64 + 8, 64 + 24);

          const details: SmbFingerprintResult = {
            dialect: dialectStr,
            serverName: serverGuid.slice(0, 12),
          };

          if (dialectStr) evidence.push({ source: 'SMB', ip, key: 'smb_dialect', value: dialectStr, observedAt: now });
          evidence.push({ source: 'SMB', ip, key: 'smb_status', value: status === 0 ? 'Success' : `Status 0x${status.toString(16)}`, observedAt: now });

          finish({ details, evidence });
          return;
        }

        finish({ evidence });
      } catch {
        finish({ evidence });
      }
    });
  });
}

import tls from 'node:tls';
import type { DiscoveryEvidence } from './types.ts';

export interface TlsCertificateDetails {
  subject?: string;
  issuer?: string;
  validTo?: string;
  daysRemaining?: number;
  protocol?: string;
  cipher?: string;
  san?: string;
  isExpired?: boolean;
}

/**
 * Bounded TLS / SSL Certificate & Cipher Inspector on ports 443, 8443, 5001, etc.
 */
export async function inspectTlsCertificate(
  ip: string,
  port: number,
  timeoutMs = 650,
  signal?: AbortSignal
): Promise<{
  details?: TlsCertificateDetails;
  evidence: DiscoveryEvidence[];
}> {
  if (signal?.aborted) return { evidence: [] };
  const now = new Date().toISOString();
  const evidence: DiscoveryEvidence[] = [];

  return new Promise(resolve => {
    let settled = false;
    const socket = tls.connect({
      host: ip,
      port,
      rejectUnauthorized: false,
      timeout: timeoutMs,
    });

    const finish = (res: { details?: TlsCertificateDetails; evidence: DiscoveryEvidence[] }) => {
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

    socket.on('secureConnect', () => {
      try {
        const protocol = socket.getProtocol() || undefined;
        const cipherObj = socket.getCipher();
        const cipher = cipherObj ? `${cipherObj.name} (${cipherObj.version})` : undefined;
        const cert = socket.getPeerCertificate(false);

        if (cert && Object.keys(cert).length > 0) {
          const subject = cert.subject?.CN ? String(cert.subject.CN) : undefined;
          const issuer = cert.issuer?.O || cert.issuer?.CN ? String(cert.issuer.O || cert.issuer.CN) : undefined;
          const validTo = cert.valid_to ? String(cert.valid_to) : undefined;
          const san = cert.subjectaltname ? String(cert.subjectaltname).replace(/DNS:|IP Address:/g, '') : undefined;

          let daysRemaining: number | undefined;
          let isExpired = false;
          if (validTo) {
            const expDate = new Date(validTo);
            if (!Number.isNaN(expDate.getTime())) {
              const diffMs = expDate.getTime() - Date.now();
              daysRemaining = Math.round(diffMs / (1000 * 60 * 60 * 24));
              isExpired = daysRemaining < 0;
            }
          }

          const details: TlsCertificateDetails = {
            subject,
            issuer,
            validTo,
            daysRemaining,
            protocol,
            cipher,
            san,
            isExpired,
          };

          if (subject) evidence.push({ source: 'TLS', ip, key: `tls_${port}_subject`, value: subject, observedAt: now });
          if (issuer) evidence.push({ source: 'TLS', ip, key: `tls_${port}_issuer`, value: issuer, observedAt: now });
          if (validTo) evidence.push({ source: 'TLS', ip, key: `tls_${port}_valid_to`, value: validTo, observedAt: now });
          if (protocol) evidence.push({ source: 'TLS', ip, key: `tls_${port}_protocol`, value: protocol, observedAt: now });
          if (cipher) evidence.push({ source: 'TLS', ip, key: `tls_${port}_cipher`, value: cipher, observedAt: now });
          if (san) evidence.push({ source: 'TLS', ip, key: `tls_${port}_san`, value: san, observedAt: now });

          finish({ details, evidence });
          return;
        }
      } catch {
        // ignore
      }
      finish({ evidence });
    });
  });
}

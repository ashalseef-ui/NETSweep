import { timingSafeEqual } from 'node:crypto';
import { isIPv4 } from 'node:net';

export function isLoopbackHost(host: string): boolean {
  const normalized = host.toLowerCase().replace(/^\[|\]$/g, '');
  return normalized === 'localhost' || normalized === '::1' || (isIPv4(normalized) && normalized.startsWith('127.'));
}

export function hasValidBearerToken(header: string | undefined, expectedToken: string): boolean {
  const token = header?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return false;

  const received = Buffer.from(token);
  const expected = Buffer.from(expectedToken);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function validateRemoteAccess(host: string, token: string | undefined): void {
  if (isLoopbackHost(host)) return;
  if (!token || Buffer.byteLength(token) < 32 || /\s/.test(token)) {
    throw new Error('Remote access requires SEEFSCAN_API_TOKEN to be at least 32 bytes and contain no whitespace.');
  }
}

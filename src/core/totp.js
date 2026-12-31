// TOTP (RFC 6238) on top of HOTP (RFC 4226), using Web Crypto for the HMAC.
import { base32Decode } from './base32.js';

export const ALGORITHMS = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };

/** HOTP for raw key bytes and an integer counter. */
export async function hotp(keyBytes, counter, { algorithm = 'SHA1', digits = 6 } = {}) {
  const hash = ALGORITHMS[algorithm];
  if (!hash) throw new Error('Unsupported algorithm');
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash }, false, ['sign']);

  // The counter is a 64-bit big-endian integer.
  const message = new DataView(new ArrayBuffer(8));
  message.setUint32(0, Math.floor(counter / 0x100000000));
  message.setUint32(4, counter % 0x100000000);

  const mac = new DataView(await crypto.subtle.sign('HMAC', key, message.buffer));
  const offset = mac.getUint8(mac.byteLength - 1) & 0x0f;
  const binary = mac.getUint32(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export function counterAt(timeMs, period = 30) {
  return Math.floor(timeMs / 1000 / period);
}

/** Seconds (fractional) until the current code expires. */
export function secondsLeft(timeMs, period = 30) {
  const seconds = timeMs / 1000;
  return period - (seconds - Math.floor(seconds / period) * period);
}

/** Code for an account at a point in time. */
export function totp(account, timeMs) {
  return hotp(base32Decode(account.secret), counterAt(timeMs, account.period), account);
}

/** "123456" → "123 456", "12345678" → "1234 5678". */
export function formatCode(code) {
  const half = code.length / 2;
  return `${code.slice(0, half)} ${code.slice(half)}`;
}

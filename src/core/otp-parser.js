// otpauth:// setup links, and the otpauth-migration:// links in Google Authenticator exports.
import { base32Encode } from './base32.js';
import { UserError, makeAccount } from './account.js';

function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text; // A stray "%" in a hand-made link.
  }
}

/** otpauth://totp/Issuer:account?secret=…&issuer=… → account */
export function parseOtpauth(uri) {
  const match = /^otpauth:\/\/([^/?#]+)\/?([^?#]*)(?:\?([^#]*))?/i.exec(String(uri).trim());
  if (!match) throw new UserError('This isn’t a setup link. It should start with otpauth://');
  const type = match[1].toLowerCase();
  if (type === 'hotp') throw new UserError('This is a counter-based (HOTP) code. Only time-based codes are supported.');
  if (type !== 'totp') throw new UserError('This setup link is of an unknown type.');

  const label = decode(match[2]);
  const params = new Map(
    [...new URLSearchParams(match[3] ?? '')].map(([key, value]) => [key.toLowerCase(), value]),
  );
  if (!params.get('secret')) throw new UserError('This setup link has no secret key in it.');

  // The label is "issuer:account" or just "account". The issuer itself may contain a colon.
  const named = params.get('issuer')?.trim() ?? '';
  const colon = named && label.startsWith(`${named}:`) ? named.length : label.indexOf(':');
  let account = colon >= 0 ? label.slice(colon + 1) : label;
  if (named && account.trim() === named) account = '';
  return makeAccount({
    issuer: named || label.slice(0, Math.max(colon, 0)).trim(),
    account,
    secret: params.get('secret'),
    algorithm: params.get('algorithm') || 'SHA1',
    digits: params.get('digits') || 6,
    period: params.get('period') || 30,
  });
}

export function toOtpauth(a) {
  const part = encodeURIComponent;
  const label = a.account ? `${part(a.issuer)}:${part(a.account)}` : part(a.issuer);
  return `otpauth://totp/${label}?secret=${a.secret}&issuer=${part(a.issuer)}` +
    `&algorithm=${a.algorithm}&digits=${a.digits}&period=${a.period}`;
}

/** Minimal protobuf reader: yields [field number, value]; values are numbers or byte arrays. */
function* protobuf(bytes) {
  let at = 0;
  const varint = () => {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      if (at >= bytes.length || scale > 2 ** 63) throw new Error('Truncated');
      const byte = bytes[at++];
      value += (byte & 127) * scale;
      if (byte < 128) return value;
    }
  };
  while (at < bytes.length) {
    const tag = varint();
    const wire = tag % 8;
    let value;
    if (wire === 0) {
      value = varint();
    } else if (wire === 2) {
      const length = varint();
      if (at + length > bytes.length) throw new Error('Truncated');
      value = bytes.subarray(at, (at += length));
    } else {
      throw new Error('Unexpected wire type');
    }
    yield [Math.floor(tag / 8), value];
  }
}

/** Google Authenticator "Transfer accounts" link → { accounts, unsupported, part, parts } */
export function parseMigration(uri) {
  const result = { accounts: [], unsupported: 0, part: 1, parts: 1 };
  try {
    // "+" means a space in query strings, but here it is an unescaped base64 character.
    const data = /[?&]data=([^&#]+)/.exec(uri)[1];
    const bytes = Uint8Array.from(atob(decode(data).replace(/ /g, '+')), (c) => c.charCodeAt(0));
    const text = (value) => new TextDecoder().decode(value);
    for (const [field, value] of protobuf(bytes)) {
      if (field === 3) result.parts = value || 1;
      if (field === 4) result.part = value + 1;
      if (field !== 1) continue;
      const f = Object.fromEntries(protobuf(value));
      const algorithm = ['SHA1', 'SHA1', 'SHA256', 'SHA512'][f[4] ?? 0];
      if (f[6] !== 2 || !algorithm) { // Counter-based, or MD5.
        result.unsupported++;
        continue;
      }
      const name = f[2] ? text(f[2]) : '';
      const colon = name.indexOf(':');
      result.accounts.push(makeAccount({
        issuer: (f[3] ? text(f[3]) : '') || (colon >= 0 ? name.slice(0, colon) : ''),
        account: name.slice(colon + 1),
        secret: base32Encode(f[1] ?? []),
        algorithm,
        digits: f[5] === 2 ? 8 : 6,
      }));
    }
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError('This Google Authenticator export couldn’t be read.');
  }
  if (!result.accounts.length) throw new UserError('This export contains no time-based codes.');
  return result;
}

/** Anything found in a QR code or pasted by the user. */
export function parseSetupText(text) {
  const value = String(text).trim();
  if (/^otpauth-migration:/i.test(value)) return parseMigration(value);
  if (/^otpauth:/i.test(value)) return { accounts: [parseOtpauth(value)], unsupported: 0, part: 1, parts: 1 };
  throw new UserError('This isn’t a 2FA setup code. Look for the QR code or link on the service’s two-factor settings page.');
}

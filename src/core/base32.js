// RFC 4648 base32, as used for authenticator setup keys.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Uppercases and removes the spaces, dashes and padding that services add for readability. */
export function normalizeSecret(input) {
  return String(input ?? '').replace(/[\s\-‐-―]/g, '').replace(/=+$/, '').toUpperCase();
}

/** Returns an error message for a setup key, or null when it is usable. */
export function secretError(input) {
  const secret = normalizeSecret(input);
  if (!secret) return 'Enter the setup key.';
  const bad = [...secret].find((c) => !ALPHABET.includes(c));
  if (bad) {
    return '0189'.includes(bad)
      ? `Setup keys never contain “${bad}”. Check for a mistyped letter (O, I, B or G).`
      : `“${bad}” can’t be part of a setup key. Use only A–Z and 2–7.`;
  }
  if (secret.length < 8) return 'This setup key is too short. Check that you copied all of it.';
  return null;
}

export function base32Decode(input) {
  const secret = normalizeSecret(input);
  const out = new Uint8Array(Math.floor((secret.length * 5) / 8));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (const char of secret) {
    const value = ALPHABET.indexOf(char);
    if (value < 0) throw new Error('Invalid base32 character');
    buffer = ((buffer << 5) | value) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out[index++] = (buffer >>> bits) & 0xff;
    }
  }
  return out;
}

export function base32Encode(bytes) {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xfff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

// Passphrase-based encryption: PBKDF2-HMAC-SHA-256 → AES-256-GCM.
// The same sealed format protects the vault on disk and exported backups.
import { UserError } from '../core/account.js';

export const ITERATIONS = 600_000;
const MAX_ITERATIONS = 10_000_000; // A crafted backup must not freeze the browser.
const VERSION = 1;

export const toBase64 = (bytes) => {
  let text = '';
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text);
};
export const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export class WrongPassphraseError extends UserError {
  constructor() {
    super('That passphrase isn’t correct.', 'passphrase');
  }
}

export function newKdf() {
  return {
    name: 'PBKDF2',
    hash: 'SHA-256',
    iterations: ITERATIONS,
    salt: toBase64(crypto.getRandomValues(new Uint8Array(16))),
  };
}

export async function deriveKey(passphrase, kdf) {
  const { name, hash, iterations, salt } = kdf ?? {};
  if (name !== 'PBKDF2' || hash !== 'SHA-256' || !Number.isInteger(iterations) ||
      iterations < 100_000 || iterations > MAX_ITERATIONS || typeof salt !== 'string') {
    throw new UserError('This encrypted data is damaged or from a newer version.');
  }
  // NFKC: the same passphrase typed on another system must give the same bytes.
  const bytes = new TextEncoder().encode(passphrase.normalize('NFKC'));
  const material = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name, hash, iterations, salt: fromBase64(salt) }, material, 256);
  return new Uint8Array(bits);
}

const importAes = (raw, usage) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [usage]);

/** The header is authenticated, so its fields can't be swapped or altered unnoticed. */
const headerBytes = ({ format, version, kdf }) =>
  new TextEncoder().encode(JSON.stringify([format, version, kdf.name, kdf.hash, kdf.iterations, kdf.salt]));

export async function seal(rawKey, kdf, format, value) {
  const sealed = { format, version: VERSION, kdf };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: headerBytes(sealed) },
    await importAes(rawKey, 'encrypt'),
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return { ...sealed, cipher: { name: 'AES-GCM', iv: toBase64(iv) }, data: toBase64(data) };
}

export async function open(rawKey, sealed, format) {
  if (sealed?.format !== format || sealed.version !== VERSION || sealed.cipher?.name !== 'AES-GCM') {
    throw new UserError('This encrypted data is damaged or from a newer version.');
  }
  let plain;
  try {
    plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(sealed.cipher.iv), additionalData: headerBytes(sealed) },
      await importAes(rawKey, 'decrypt'),
      fromBase64(sealed.data),
    );
  } catch {
    // AES-GCM can't tell a wrong key from altered data.
    throw new WrongPassphraseError();
  }
  return JSON.parse(new TextDecoder().decode(plain));
}

export const BACKUP_FORMAT = 'codes-backup';

export async function createBackup(accounts, passphrase) {
  const kdf = newKdf();
  const sealed = await seal(await deriveKey(passphrase, kdf), kdf, BACKUP_FORMAT, { accounts });
  return JSON.stringify(sealed, null, 2);
}

/** Returns the sealed backup if the text is one, otherwise null. */
export function readBackup(text) {
  try {
    const json = JSON.parse(text);
    return json?.format === BACKUP_FORMAT ? json : null;
  } catch {
    return null;
  }
}

export async function openBackup(sealed, passphrase) {
  const { accounts } = await open(await deriveKey(passphrase, sealed.kdf), sealed, BACKUP_FORMAT);
  return accounts;
}

const COMMON = /^(password|passphrase|qwerty|letmein|iloveyou|welcome|admin)?[\d!@#$%^&*._-]*$/i;

/** Returns what is wrong with a new passphrase, or null. */
export function passphraseError(passphrase) {
  if ([...passphrase].length < 10) return 'Use at least 10 characters. A few unrelated words work well.';
  if (new Set(passphrase.toLowerCase()).size < 5 || COMMON.test(passphrase)) {
    return 'This passphrase is too easy to guess.';
  }
  return null;
}

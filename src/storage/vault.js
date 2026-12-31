// The encrypted account list, and whether it is unlocked.
//
// While unlocked, the derived key is kept in chrome.storage.session: memory only, never written to
// disk, unreadable for websites, and gone when the browser closes. Without it the passphrase would
// be needed each time the popup opens, because a popup loses all its memory when it closes.
import { UserError, mergeAccounts } from '../core/account.js';
import { disk, memory } from './database.js';
import { deriveKey, fromBase64, newKdf, open, seal, toBase64, WrongPassphraseError } from './encryption.js';
import { loadSettings } from './settings.js';

const FORMAT = 'codes-vault';
export const LOCK_ALARM = 'auto-lock';

export class LockedError extends UserError {
  constructor() {
    super('Codes is locked.');
  }
}

/** The popup and a tab can be open together: one reads or writes at a time. */
const exclusive = (task) => navigator.locks.request('vault', task);

async function currentKey() {
  const lockAt = await memory.get('lockAt');
  if (lockAt && Date.now() >= lockAt) {
    await lock();
    return null;
  }
  const key = await memory.get('key');
  return key ? fromBase64(key) : null;
}

async function requireKey() {
  const key = await currentKey();
  if (!key) throw new LockedError();
  return key;
}

/** 'new' | 'locked' | 'unlocked' */
export async function status() {
  if (!(await disk.get('vault'))) return 'new';
  return (await currentKey()) ? 'unlocked' : 'locked';
}

/** Restarts the auto-lock countdown. */
export async function touch() {
  const { autoLockMinutes } = await loadSettings();
  if (!autoLockMinutes) {
    await memory.remove('lockAt');
    await chrome.alarms.clear(LOCK_ALARM);
    return;
  }
  const lockAt = Date.now() + autoLockMinutes * 60_000;
  await memory.set('lockAt', lockAt);
  await chrome.alarms.create(LOCK_ALARM, { when: lockAt });
}

export async function lock() {
  await memory.remove(['key', 'lockAt']);
  await chrome.alarms.clear(LOCK_ALARM);
}

/** Called by the alarm. If the deadline has moved in the meantime, waits for the new one. */
export async function lockIfDue() {
  if (!(await currentKey())) return;
  const lockAt = await memory.get('lockAt');
  if (lockAt) await chrome.alarms.create(LOCK_ALARM, { when: lockAt });
}

async function remember(key) {
  await touch();
  await memory.set('key', toBase64(key));
}

export function create(passphrase) {
  return exclusive(async () => {
    if (await disk.get('vault')) throw new UserError('Codes is already set up.');
    const kdf = newKdf();
    const key = await deriveKey(passphrase, kdf);
    // Key first: open windows go straight from set-up to the app when the vault appears.
    await remember(key);
    await disk.set('vault', await seal(key, kdf, FORMAT, { accounts: [] }));
  });
}

/** Derives the key and proves that it opens the vault. */
async function checkedKey(passphrase) {
  const sealed = await disk.get('vault');
  if (!sealed) throw new UserError('Codes isn’t set up yet.');
  const key = await deriveKey(passphrase, sealed.kdf);
  return { key, data: await open(key, sealed, FORMAT) };
}

export function unlock(passphrase) {
  return exclusive(async () => remember((await checkedKey(passphrase)).key));
}

/** Throws WrongPassphraseError unless it is the right one. */
export function verify(passphrase) {
  return exclusive(async () => {
    await requireKey();
    await checkedKey(passphrase);
  });
}

export function readAccounts() {
  return exclusive(async () => (await open(await requireKey(), await disk.get('vault'), FORMAT)).accounts);
}

/** Applies `change(accounts) → accounts` to the latest stored list. */
function mutate(change) {
  return exclusive(async () => {
    const key = await requireKey();
    const sealed = await disk.get('vault');
    const { accounts } = await open(key, sealed, FORMAT);
    const next = change(accounts);
    await disk.set('vault', await seal(key, sealed.kdf, FORMAT, { accounts: next }));
    return next;
  });
}

export async function addAccounts(incoming) {
  let result;
  await mutate((accounts) => {
    result = mergeAccounts(accounts, incoming);
    return result.accounts;
  });
  return { added: result.added, skipped: result.skipped };
}

export function updateAccount(id, patch) {
  return mutate((accounts) => {
    if (!accounts.some((a) => a.id === id)) throw new UserError('This account no longer exists.');
    return accounts.map((a) => (a.id === id ? { ...a, ...patch, id } : a));
  });
}

export function deleteAccount(id) {
  return mutate((accounts) => accounts.filter((a) => a.id !== id));
}

/** Re-encrypts everything under a key from the new passphrase and a new salt. */
export function changePassphrase(current, next) {
  return exclusive(async () => {
    await requireKey();
    const { data } = await checkedKey(current);
    const kdf = newKdf();
    const key = await deriveKey(next, kdf);
    await disk.set('vault', await seal(key, kdf, FORMAT, data));
    await remember(key);
  });
}

export function erase() {
  return exclusive(async () => {
    await disk.remove('vault');
    await lock();
  });
}

export { WrongPassphraseError };

import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeAccount } from '../src/core/account.js';
import { createBackup, openBackup, passphraseError, readBackup } from '../src/storage/encryption.js';
import * as vault from '../src/storage/vault.js';
import { saveSettings } from '../src/storage/settings.js';

// In-memory stand-ins for the few extension APIs the vault uses.
const stores = {};
const alarms = new Map();
const fakeArea = (name) => ({
  get: async (key) => structuredClone(key in stores[name] ? { [key]: stores[name][key] } : {}),
  set: async (items) => void Object.assign(stores[name], structuredClone(items)),
  remove: async (keys) => { for (const key of [keys].flat()) delete stores[name][key]; },
});
globalThis.chrome = {
  storage: { local: fakeArea('local'), session: fakeArea('session') },
  alarms: { create: async (name, info) => void alarms.set(name, info), clear: async (name) => alarms.delete(name) },
};
beforeEach(() => {
  stores.local = {};
  stores.session = {};
  alarms.clear();
});

const PASS = 'correct horse battery';
const SECRET = 'JBSWY3DPEHPK3PXP';
const github = () => makeAccount({ issuer: 'GitHub', account: 'me@example.com', secret: SECRET });

test('create, add, lock, unlock', async () => {
  assert.equal(await vault.status(), 'new');
  await vault.create(PASS);
  assert.equal(await vault.status(), 'unlocked');
  assert.deepEqual(await vault.addAccounts([github()]), { added: 1, skipped: 0 });
  assert.deepEqual(await vault.addAccounts([github()]), { added: 0, skipped: 1 });

  await vault.lock();
  assert.equal(await vault.status(), 'locked');
  assert.deepEqual(stores.session, {});
  await assert.rejects(vault.readAccounts(), vault.LockedError);
  await assert.rejects(vault.addAccounts([github()]), vault.LockedError);
  await assert.rejects(vault.unlock('wrong passphrase'), vault.WrongPassphraseError);
  assert.equal(await vault.status(), 'locked');

  await vault.unlock(PASS);
  assert.equal((await vault.readAccounts())[0].issuer, 'GitHub');
});

test('nothing readable reaches the disk', async () => {
  await vault.create(PASS);
  await vault.addAccounts([github()]);
  const written = JSON.stringify(stores.local);
  for (const text of [SECRET, 'GitHub', 'me@example.com', PASS, stores.session.key]) assert.ok(!written.includes(text), text);
});

test('every save uses a fresh IV', async () => {
  await vault.create(PASS);
  const before = stores.local.vault.cipher.iv;
  await vault.addAccounts([github()]);
  assert.notEqual(stores.local.vault.cipher.iv, before);
});

test('altered data or header is refused', async () => {
  await vault.create(PASS);
  const good = structuredClone(stores.local.vault);
  stores.local.vault.data = (good.data[0] === 'A' ? 'B' : 'A') + good.data.slice(1);
  await assert.rejects(vault.readAccounts());
  stores.local.vault = { ...good, kdf: { ...good.kdf, iterations: 100_000 } };
  await assert.rejects(vault.readAccounts());
  stores.local.vault = { ...good, kdf: { ...good.kdf, iterations: 1 } };
  await assert.rejects(vault.unlock(PASS), /damaged/);
});

test('parallel changes are not lost', async () => {
  await vault.create(PASS);
  await Promise.all(['A', 'B', 'C', 'D'].map((issuer) => vault.addAccounts([makeAccount({ issuer, secret: SECRET })])));
  assert.equal((await vault.readAccounts()).length, 4);
});

test('edit and delete', async () => {
  await vault.create(PASS);
  const account = github();
  await vault.addAccounts([account]);
  await vault.updateAccount(account.id, { pinned: true, id: 'other' });
  assert.deepEqual(await vault.readAccounts(), [{ ...account, pinned: true }]);
  await assert.rejects(vault.updateAccount('nope', {}), /no longer exists/);
  await vault.deleteAccount(account.id);
  assert.deepEqual(await vault.readAccounts(), []);
});

test('changing the passphrase', async () => {
  await vault.create(PASS);
  await vault.addAccounts([github()]);
  await assert.rejects(vault.changePassphrase('nope nope nope', 'another good one'), vault.WrongPassphraseError);
  await vault.changePassphrase(PASS, 'another good one');
  assert.equal((await vault.readAccounts()).length, 1);
  await vault.lock();
  await assert.rejects(vault.unlock(PASS), vault.WrongPassphraseError);
  await vault.unlock('another good one');
  assert.equal((await vault.readAccounts()).length, 1);
});

test('auto-lock', async () => {
  await vault.create(PASS);
  assert.ok(alarms.get(vault.LOCK_ALARM).when > Date.now() + 4 * 60_000);
  await vault.lockIfDue();
  assert.equal(await vault.status(), 'unlocked');
  stores.session.lockAt = Date.now() - 1;
  await vault.lockIfDue();
  assert.deepEqual(stores.session, {});
  assert.equal(await vault.status(), 'locked');

  await saveSettings({ autoLockMinutes: 0 });
  await vault.unlock(PASS);
  assert.equal(stores.session.lockAt, undefined);
  assert.equal(alarms.size, 0);
});

test('erase', async () => {
  await vault.create(PASS);
  await vault.erase();
  assert.equal(await vault.status(), 'new');
  assert.deepEqual(stores.session, {});
});

test('backups', async () => {
  const text = await createBackup([github()], 'backup passphrase');
  assert.ok(!text.includes(SECRET) && !text.includes('GitHub'));
  const sealed = readBackup(text);
  await assert.rejects(openBackup(sealed, PASS), vault.WrongPassphraseError);
  assert.equal((await openBackup(sealed, 'backup passphrase'))[0].secret, SECRET);
  assert.equal(readBackup('otpauth://'), null);
  assert.equal(readBackup('{"format":"other"}'), null);
});

test('weak passphrases', () => {
  for (const weak of ['short', 'aaaaaaaaaaaa', 'password123456', '1234567890123']) assert.ok(passphraseError(weak), weak);
  assert.equal(passphraseError(PASS), null);
});

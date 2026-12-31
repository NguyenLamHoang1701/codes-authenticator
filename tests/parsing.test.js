import test from 'node:test';
import assert from 'node:assert/strict';
import { base32Encode } from '../src/core/base32.js';
import { accountGlyph, makeAccount, mergeAccounts, searchAccounts, sortAccounts } from '../src/core/account.js';
import { parseMigration, parseOtpauth, parseSetupText, toOtpauth } from '../src/core/otp-parser.js';
import { parseImport } from '../src/core/importers.js';

const S = 'JBSWY3DPEHPK3PXP';
const pick = ({ issuer, account, secret, algorithm, digits, period }) =>
  ({ issuer, account, secret, algorithm, digits, period });

test('otpauth: full link', () => {
  assert.deepEqual(
    pick(parseOtpauth(`otpauth://totp/ACME%20Co:john%40example.com?secret=${S}&issuer=ACME%20Co&algorithm=SHA256&digits=8&period=60`)),
    { issuer: 'ACME Co', account: 'john@example.com', secret: S, algorithm: 'SHA256', digits: 8, period: 60 },
  );
});

test('otpauth: defaults and odd but valid shapes', () => {
  const cases = [
    [`otpauth://totp/GitHub:me?secret=${S}`, 'GitHub', 'me'],
    [`otpauth://totp/me@x.com?secret=${S}&issuer=Sony`, 'Sony', 'me@x.com'],
    [`otpauth://totp/me@x.com?secret=${S}`, 'me@x.com', ''],
    [`otpauth://totp/GitHub%3A%20me?secret=${S}`, 'GitHub', 'me'],
    [`OTPAUTH://TOTP/GitHub:me?SECRET=${S.toLowerCase()}`, 'GitHub', 'me'],
    [`otpauth://totp/?secret=${S}&issuer=A+B`, 'A B', ''],
    [`otpauth://totp/100%:me?secret=${S}`, '100%', 'me'],
  ];
  for (const [uri, issuer, account] of cases) {
    assert.deepEqual(pick(parseOtpauth(uri)), { issuer, account, secret: S, algorithm: 'SHA1', digits: 6, period: 30 }, uri);
  }
});

test('otpauth: refused links say why', () => {
  const cases = [
    ['https://example.com', /setup link/],
    [`otpauth://hotp/A:b?secret=${S}&counter=1`, /HOTP/],
    ['otpauth://totp/A:b', /no secret/],
    ['otpauth://totp/A:b?secret=1111', /never contain/],
    [`otpauth://totp/A:b?secret=${S}&algorithm=MD5`, /MD5/],
    [`otpauth://totp/A:b?secret=${S}&digits=7`, /6 and 8/],
    [`otpauth://totp/A:b?secret=${S}&period=0`, /period/],
    [`otpauth://totp/A:b?secret=${S}&period=abc`, /period/],
  ];
  for (const [uri, message] of cases) assert.throws(() => parseOtpauth(uri), { name: 'UserError', message }, uri);
  assert.throws(() => parseSetupText('hello'), /2FA setup code/);
});

test('otpauth: written links read back the same', () => {
  const a = makeAccount({ issuer: 'Ünï & Co: x?', account: 'a+b@x.com', secret: S, algorithm: 'SHA512', digits: 8, period: 45 });
  assert.deepEqual(pick(parseOtpauth(toOtpauth(a))), pick(a));
});

// Builds a Google Authenticator export the way its published .proto describes it.
const field = (n, value) => typeof value === 'number' ? [n << 3, value] : [(n << 3) | 2, value.length, ...value];
const utf8 = (text) => [...new TextEncoder().encode(text)];
const entry = (secret, name, issuer, algorithm, digits, type) => field(1, [
  ...field(1, secret), ...field(2, utf8(name)), ...field(3, utf8(issuer)),
  ...field(4, algorithm), ...field(5, digits), ...field(6, type),
]);
const migration = (bytes) => `otpauth-migration://offline?data=${encodeURIComponent(btoa(String.fromCharCode(...bytes)))}`;

test('Google Authenticator export', () => {
  const secret = [72, 101, 108, 108, 111, 33, 222, 173, 190, 239];
  const result = parseMigration(migration([
    ...entry(secret, 'GitHub:me', 'GitHub', 1, 1, 2),
    ...entry(secret, 'you', 'Sony', 3, 2, 2),
    ...entry(secret, 'counter', 'Old', 1, 1, 1),
    ...field(2, 1), ...field(3, 2), ...field(4, 1), ...field(5, 99),
  ]));
  assert.deepEqual(result.accounts.map(pick), [
    { issuer: 'GitHub', account: 'me', secret: S, algorithm: 'SHA1', digits: 6, period: 30 },
    { issuer: 'Sony', account: 'you', secret: S, algorithm: 'SHA512', digits: 8, period: 30 },
  ]);
  assert.deepEqual([result.unsupported, result.part, result.parts], [1, 2, 2]);
  assert.equal(base32Encode(Uint8Array.from(secret)), S);
  assert.throws(() => parseMigration('otpauth-migration://offline?data=AAAA'), /couldn’t be read/);
  assert.throws(() => parseMigration('otpauth-migration://offline'), /couldn’t be read/);
});

test('import files', () => {
  const links = parseImport(`otpauth://totp/A:b?secret=${S}\r\n\r\nnonsense\notpauth://totp/C:d?secret=${S}\n`);
  assert.deepEqual([links.accounts.length, links.unsupported], [2, 1]);

  const aegis = parseImport(JSON.stringify({ version: 1, header: { slots: null, params: null }, db: { version: 2, entries: [
    { type: 'totp', name: 'me', issuer: 'Sony', info: { secret: S, algo: 'SHA256', digits: 6, period: 30 } },
    { type: 'steam', name: 'me', issuer: 'Steam', info: { secret: S, algo: 'SHA1', digits: 5, period: 30 } },
  ] } }));
  assert.deepEqual([aegis.accounts[0].issuer, aegis.accounts[0].algorithm, aegis.unsupported], ['Sony', 'SHA256', 1]);

  const twofas = parseImport(JSON.stringify({ schemaVersion: 4, services: [
    { name: 'X', secret: S, otp: { account: 'me', digits: 6, period: 30, algorithm: 'SHA1', tokenType: 'TOTP' } },
  ] }));
  assert.deepEqual([twofas.accounts[0].issuer, twofas.accounts[0].account], ['X', 'me']);

  assert.throws(() => parseImport(JSON.stringify({ header: { slots: [] }, db: 'base64' })), /encrypted/);
  assert.throws(() => parseImport('{"a":1}'), /isn’t supported/);
  assert.throws(() => parseImport('nothing here'), /No time-based/);
});

test('accounts: search, sort, merge, icons', () => {
  const list = [['X', 'zed'], ['dropbox', 'amy'], ['Café', 'bob']].map(([issuer, account]) => makeAccount({ issuer, account, secret: S }));
  assert.deepEqual(sortAccounts(list).map((a) => a.issuer), ['Café', 'dropbox', 'X']);
  list[0].lastUsedAt = 5;
  assert.deepEqual(sortAccounts(list, 'recent').map((a) => a.issuer), ['X', 'Café', 'dropbox']);
  assert.deepEqual(searchAccounts(list, 'cafe BO').map((a) => a.issuer), ['Café']);
  const merged = mergeAccounts(list, [makeAccount({ issuer: 'DROPBOX', account: 'amy', secret: S }), makeAccount({ issuer: 'New', secret: S })]);
  assert.deepEqual([merged.added, merged.skipped, merged.accounts.length], [1, 1, 4]);
  assert.equal(accountGlyph(makeAccount({ issuer: 'sony', secret: S })), 'S');
  assert.equal(accountGlyph(makeAccount({ issuer: 'sony', secret: S, glyph: '👩‍💻' })), '👩‍💻');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { base32Decode, base32Encode, normalizeSecret, secretError } from '../src/core/base32.js';
import { counterAt, formatCode, hotp, secondsLeft, totp } from '../src/core/totp.js';

const ascii = (text) => new TextEncoder().encode(text);

test('RFC 4226 appendix D: HOTP values', async () => {
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  for (const [counter, code] of expected.entries()) {
    assert.equal(await hotp(ascii('12345678901234567890'), counter), code);
  }
});

// The seeds are repeated to the hash's length, as in the RFC's reference code (and erratum 2866).
const SEEDS = {
  SHA1: '12345678901234567890',
  SHA256: '12345678901234567890123456789012',
  SHA512: '1234567890123456789012345678901234567890123456789012345678901234',
};
const VECTORS = [
  [59, '94287082', '46119246', '90693936'],
  [1111111109, '07081804', '68084774', '25091201'],
  [1111111111, '14050471', '67062674', '99943326'],
  [1234567890, '89005924', '91819424', '93441116'],
  [2000000000, '69279037', '90698825', '38618901'],
  [20000000000, '65353130', '77737706', '47863826'],
];
for (const [i, algorithm] of ['SHA1', 'SHA256', 'SHA512'].entries()) {
  test(`RFC 6238 appendix B: ${algorithm}`, async () => {
    const account = { secret: base32Encode(ascii(SEEDS[algorithm])), algorithm, digits: 8, period: 30 };
    for (const [seconds, ...codes] of VECTORS) {
      assert.equal(await totp(account, seconds * 1000), codes[i], `T=${seconds}`);
      assert.equal(await totp({ ...account, digits: 6 }, seconds * 1000), codes[i].slice(2));
    }
  });
}

test('codes change exactly on the period boundary', () => {
  assert.equal(counterAt(29_999), 0);
  assert.equal(counterAt(30_000), 1);
  assert.equal(secondsLeft(30_000), 30);
  assert.equal(secondsLeft(59_000), 1);
  assert.equal(secondsLeft(59_000, 60), 1);
});

test('counters above 32 bits', async () => {
  assert.notEqual(await hotp(ascii(SEEDS.SHA1), 2 ** 32), await hotp(ascii(SEEDS.SHA1), 0));
});

test('RFC 4648 base32 vectors, both ways', () => {
  const vectors = { f: 'MY', fo: 'MZXQ', foo: 'MZXW6', foob: 'MZXW6YQ', fooba: 'MZXW6YTB', foobar: 'MZXW6YTBOI' };
  for (const [plain, encoded] of Object.entries(vectors)) {
    assert.equal(base32Encode(ascii(plain)), encoded);
    assert.deepEqual(base32Decode(encoded), ascii(plain));
  }
  const random = crypto.getRandomValues(new Uint8Array(64));
  assert.deepEqual(base32Decode(base32Encode(random)), random);
});

test('setup keys: formatting is forgiven, mistakes are not', () => {
  assert.equal(normalizeSecret(' jbsw y3dp-ehpk 3pxp== '), 'JBSWY3DPEHPK3PXP');
  assert.equal(secretError('jbsw y3dp ehpk 3pxp'), null);
  assert.match(secretError(''), /Enter/);
  assert.match(secretError('JBSWY3DP1'), /never contain “1”/);
  assert.match(secretError('JBSWY3DP$'), /can’t be part/);
  assert.match(secretError('ABC'), /too short/);
});

test('code formatting', () => {
  assert.equal(formatCode('012345'), '012 345');
  assert.equal(formatCode('01234567'), '0123 4567');
});

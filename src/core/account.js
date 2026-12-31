// The one place where data from forms, QR codes and import files becomes an account.
import { normalizeSecret, secretError } from './base32.js';
import { ALGORITHMS } from './totp.js';

export const COLORS = [
  'blue', 'indigo', 'purple', 'pink', 'red', 'orange',
  'yellow', 'green', 'teal', 'cyan', 'brown', 'graphite',
];

/** An error whose message is written for the user. */
export class UserError extends Error {
  constructor(message, field) {
    super(message);
    this.name = 'UserError';
    this.field = field;
  }
}

const clean = (value, max) =>
  String(value ?? '').replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ').trim().slice(0, max);

export function normalizeAlgorithm(value) {
  const name = String(value || 'SHA1').toUpperCase().replace(/^HMAC-?/, '').replace('-', '');
  if (!Object.hasOwn(ALGORITHMS, name)) throw new UserError(`The algorithm “${clean(value, 20)}” isn’t supported.`, 'algorithm');
  return name;
}

/** First visible character(s) of an icon, keeping emoji whole. */
export function cleanGlyph(value) {
  const segments = [...new Intl.Segmenter().segment(clean(value, 40))].map((s) => s.segment);
  return segments.slice(0, 2).join('');
}

/** Validates and completes an account. Throws UserError. */
export function makeAccount(input, now = Date.now()) {
  const issuer = clean(input.issuer, 100);
  const account = clean(input.account, 200);
  if (!issuer && !account) throw new UserError('Enter a service name.', 'issuer');

  const problem = secretError(input.secret);
  if (problem) throw new UserError(problem, 'secret');

  const digits = Number(input.digits ?? 6);
  if (digits !== 6 && digits !== 8) throw new UserError('Only 6 and 8 digit codes are supported.', 'digits');

  const period = Number(input.period ?? 30);
  if (!Number.isInteger(period) || period < 5 || period > 300) {
    throw new UserError('The period must be a whole number from 5 to 300 seconds.', 'period');
  }

  const time = (value) => (Number.isFinite(value) && value > 0 ? value : null);
  return {
    id: crypto.randomUUID(),
    issuer: issuer || account,
    account: issuer ? account : '',
    secret: normalizeSecret(input.secret),
    algorithm: normalizeAlgorithm(input.algorithm),
    digits,
    period,
    color: COLORS.includes(input.color) ? input.color : null,
    glyph: cleanGlyph(input.glyph),
    pinned: input.pinned === true,
    createdAt: time(input.createdAt) ?? now,
    lastUsedAt: time(input.lastUsedAt),
  };
}

export const isSame = (a, b) =>
  a.secret === b.secret && a.issuer.toLowerCase() === b.issuer.toLowerCase() &&
  a.account.toLowerCase() === b.account.toLowerCase();

/** Adds the accounts that aren't there yet. */
export function mergeAccounts(existing, incoming) {
  const accounts = [...existing];
  let added = 0;
  for (const account of incoming) {
    if (accounts.some((other) => isSame(other, account))) continue;
    accounts.push(account);
    added++;
  }
  return { accounts, added, skipped: incoming.length - added };
}

/** The colour chosen by the user, or a stable one derived from the name. */
export function accountColor(account) {
  if (account.color) return account.color;
  let hash = 0;
  for (const char of account.issuer.toLowerCase()) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

export function accountGlyph(account) {
  if (account.glyph) return account.glyph;
  const [first] = new Intl.Segmenter().segment(account.issuer);
  return (first?.segment ?? '?').toUpperCase();
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export function sortAccounts(accounts, order = 'name') {
  const byName = (a, b) => collator.compare(a.issuer, b.issuer) || collator.compare(a.account, b.account);
  const byUse = (a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) || byName(a, b);
  return [...accounts].sort(order === 'recent' ? byUse : byName);
}

export function searchAccounts(accounts, query) {
  const fold = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  return accounts.filter((a) => {
    const text = fold(`${a.issuer} ${a.account}`);
    return words.every((word) => text.includes(word));
  });
}

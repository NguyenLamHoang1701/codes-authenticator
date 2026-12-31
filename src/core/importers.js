// Reads unencrypted exports of other authenticators.
import { UserError, makeAccount } from './account.js';
import { parseSetupText } from './otp-parser.js';

function fromAegis(json) {
  if (typeof json.db === 'string') {
    throw new UserError('This Aegis export is encrypted. Export it from Aegis without encryption, then delete that file after importing.');
  }
  return json.db.entries.map((e) => ({
    type: e.type, issuer: e.issuer, account: e.name, pinned: e.favorite === true,
    secret: e.info?.secret, algorithm: e.info?.algo, digits: e.info?.digits, period: e.info?.period,
  }));
}

function from2fas(json) {
  if (json.servicesEncrypted) {
    throw new UserError('This 2FAS backup is encrypted. Export it from 2FAS without a password, then delete that file after importing.');
  }
  return json.services.map((s) => ({
    type: s.otp?.tokenType ?? 'totp', issuer: s.otp?.issuer || s.name, account: s.otp?.account || s.otp?.label,
    secret: s.secret, algorithm: s.otp?.algorithm, digits: s.otp?.digits, period: s.otp?.period,
  }));
}

/** Text of an import file → { accounts, unsupported } */
export function parseImport(text) {
  const accounts = [];
  let unsupported = 0;
  let json = null;
  try {
    json = JSON.parse(text);
  } catch { /* Not JSON: a list of links. */ }

  if (json && typeof json === 'object') {
    let entries;
    if (json.db && json.header) entries = fromAegis(json);
    else if (Array.isArray(json.services)) entries = from2fas(json);
    else throw new UserError('This file format isn’t supported.');
    for (const entry of entries) {
      try {
        if (String(entry.type).toLowerCase() !== 'totp') throw new UserError('Not time-based');
        accounts.push(makeAccount(entry));
      } catch {
        unsupported++;
      }
    }
  } else {
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const parsed = parseSetupText(line);
        accounts.push(...parsed.accounts);
        unsupported += parsed.unsupported;
      } catch {
        unsupported++;
      }
    }
  }
  if (!accounts.length) throw new UserError('No time-based codes were found in this file.');
  return { accounts, unsupported };
}

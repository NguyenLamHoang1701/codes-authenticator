import { isSame, makeAccount, UserError } from '../core/account.js';
import { secretError } from '../core/base32.js';
import { parseSetupText } from '../core/otp-parser.js';
import { accountIcon } from '../components/account-icon.js';
import { h } from '../components/dom.js';
import { actionRow, field, group, infoRow, navBar, submitting } from '../components/form.js';
import { liveCode } from '../components/live-code.js';
import { toast } from '../components/toast.js';
import * as vault from '../storage/vault.js';
import { codeFields } from './edit.js';

/** Handles a pasted or dropped QR picture or setup link anywhere in a view. */
export function acceptDrops(app, node, onError) {
  async function take(data, event) {
    const file = [...data.files].find((f) => f.type.startsWith('image/'));
    const text = data.getData('text/plain');
    if (!file && !/^\s*otpauth/i.test(text)) return;
    event.preventDefault();
    try {
      const { decodeImageFile } = await import('../core/qr-scanner.js');
      app.go('confirm', parseSetupText(file ? await decodeImageFile(file) : text));
    } catch (error) {
      onError(error instanceof UserError ? error.message : 'This picture couldn’t be read.');
    }
  }
  const paste = (event) => take(event.clipboardData, event);
  document.addEventListener('paste', paste);
  node.addEventListener('dragover', (event) => event.preventDefault());
  node.addEventListener('drop', (event) => {
    event.preventDefault(); // Never open the dropped file in place of the app.
    take(event.dataTransfer, event);
  });
  return () => document.removeEventListener('paste', paste);
}

export function addView(app) {
  const error = h('p', { class: 'error', role: 'alert' });
  const node = h('div', { class: 'page' },
    navBar({ title: 'Add Verification Code', back: 'Codes', onBack: app.back }),
    h('div', { class: 'page-content' },
      group({ note: 'You can also copy a screenshot of a QR code and paste it here.' },
        actionRow({ iconName: 'qr', label: 'Scan QR Code', detail: 'With the camera or from a picture', chevron: true, action: () => app.openTab('scan') }),
        actionRow({ iconName: 'key', label: 'Enter Setup Key', detail: 'Type the key shown by the service', chevron: true, action: () => app.go('manual') }),
        actionRow({ iconName: 'link', label: 'Paste Setup Link', detail: 'Starts with otpauth://', chevron: true, action: () => app.go('link') })),
      group({}, actionRow({ iconName: 'tray', label: 'Import or Restore', detail: 'From a backup or another app', chevron: true, action: () => app.openTab('transfer') })),
      error));
  const destroy = acceptDrops(app, node, (message) => { error.textContent = message; });
  return { node, destroy, focus: () => node.querySelector('.action-row').focus({ preventScroll: true }) };
}

/** Live code that follows the form while the key is being typed. */
function codePreview(app) {
  const node = h('div', { class: 'preview', hidden: true });
  let live = null;
  return {
    node,
    show(account) {
      live = account && liveCode(account, 24);
      node.hidden = !live;
      if (live) {
        node.replaceChildren(h('span', { class: 'field-label' }, 'Current Code'), live.text, live.ring);
        live.tick(app.now());
      }
    },
    tick: (now) => live?.tick(now),
  };
}

async function save(app, accounts) {
  const { added, skipped } = await vault.addAccounts(accounts);
  if (!added) throw new UserError(accounts.length === 1 ? 'This account is already in your codes.' : 'All of these accounts are already in your codes.');
  await app.refresh();
  app.home();
  toast(accounts.length === 1 ? `${accounts[0].issuer} added` : `${added} added${skipped ? `, ${skipped} already there` : ''}`);
}

export function manualView(app) {
  const preview = codePreview(app);
  const fields = {
    issuer: field({ label: 'Service', placeholder: 'GitHub', maxlength: 100 }),
    account: field({ label: 'User Name', placeholder: 'Optional', maxlength: 200 }),
    secret: field({ label: 'Setup Key', placeholder: 'ABCD EFGH IJKL MNOP', class: 'mono' }),
    ...codeFields(),
  };
  const values = () => Object.fromEntries(Object.entries(fields).map(([name, { input }]) => [name, input.value]));
  const add = h('button', { type: 'submit', class: 'nav-action strong' }, 'Add');
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', { class: 'page', novalidate: true },
    navBar({ title: 'Setup Key', onBack: app.back, action: add }),
    h('div', { class: 'page-content' },
      group({}, fields.issuer.node, fields.account.node, fields.secret.node),
      error, preview.node,
      group({ title: 'Code Settings', note: 'Most services use these values. Change them only if yours tells you to.' },
        fields.algorithm.node, fields.digits.node, fields.period.node)));

  form.addEventListener('input', () => {
    try {
      preview.show(makeAccount({ ...values(), issuer: 'preview' }));
      error.textContent = '';
      for (const { input } of Object.values(fields)) input.removeAttribute('aria-invalid');
    } catch {
      preview.show(null);
    }
  });
  fields.secret.input.addEventListener('change', () => {
    const problem = fields.secret.input.value && secretError(fields.secret.input.value);
    error.textContent = problem || '';
    fields.secret.input.toggleAttribute('aria-invalid', Boolean(problem));
  });
  submitting(form, add, error, () => {
    if (!fields.issuer.input.value.trim()) throw new UserError('Enter a service name.', 'issuer');
    return save(app, [makeAccount(values())]);
  }, fields);
  return { node: form, tick: preview.tick, focus: () => fields.issuer.input.focus({ preventScroll: true }) };
}

export function linkView(app) {
  const input = h('textarea', { class: 'boxed mono', rows: 6, 'aria-label': 'Setup link', placeholder: 'otpauth://totp/…', spellcheck: 'false', autocomplete: 'off' });
  const next = h('button', { type: 'submit', class: 'nav-action strong' }, 'Next');
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', { class: 'page' },
    navBar({ title: 'Setup Link', onBack: app.back, action: next }),
    h('div', { class: 'page-content' }, input, error,
      h('p', { class: 'note' }, 'Links from a Google Authenticator export (otpauth-migration://) work too.')));
  submitting(form, next, error, () => app.go('confirm', parseSetupText(input.value)));
  return { node: form, focus: () => input.focus({ preventScroll: true }) };
}

/** Shows what was read before anything is saved. */
export function confirmView(app, { accounts, unsupported, part, parts }) {
  const known = accounts.filter((a) => app.accounts.some((b) => isSame(a, b))).length;
  const notes = [
    parts > 1 && `This is QR code ${part} of ${parts}. Scan the others afterwards.`,
    unsupported > 0 && `${unsupported} left out because ${unsupported === 1 ? 'it isn’t a supported time-based code' : 'they aren’t supported time-based codes'}.`,
    known > 0 && (accounts.length === 1 ? 'This account is already in your codes.' : `${known} already in your codes will be skipped.`),
  ].filter(Boolean).join(' ');
  const error = h('p', { class: 'error', role: 'alert' });
  const add = h('button', { type: 'submit', class: 'button primary large' }, accounts.length === 1 ? 'Add' : `Add ${accounts.length} Accounts`);
  const form = h('form', { class: 'page', novalidate: true }, navBar({ title: 'Confirm', onBack: app.back }));

  if (accounts.length > 1) {
    form.append(h('div', { class: 'page-content' },
      group({ note: notes }, accounts.map((a) => h('div', { class: 'row plain' }, accountIcon(a),
        h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, a.issuer), a.account && h('span', { class: 'row-subtitle' }, a.account))))),
      error, add));
    submitting(form, add, error, () => save(app, accounts));
    return { node: form, focus: () => add.focus({ preventScroll: true }) };
  }

  const [account] = accounts;
  const preview = codePreview(app);
  const fields = {
    issuer: field({ label: 'Service', value: account.issuer, maxlength: 100 }),
    account: field({ label: 'User Name', value: account.account, placeholder: 'Optional', maxlength: 200 }),
  };
  form.append(h('div', { class: 'page-content' },
    h('div', { class: 'identity' }, accountIcon(account, 'large')),
    group({}, fields.issuer.node, fields.account.node),
    preview.node,
    group({ note: 'If the service asks for a code to finish turning on two-factor authentication, enter the one above.' },
      infoRow('Setup Key', `•••• ${account.secret.slice(-4)}`),
      infoRow('Algorithm', account.algorithm),
      infoRow('Digits', String(account.digits)),
      infoRow('Refreshes Every', `${account.period} seconds`)),
    notes && h('p', { class: 'note' }, notes),
    error, add));
  preview.show(account);
  submitting(form, add, error, () => {
    if (!fields.issuer.input.value.trim()) throw new UserError('Enter a service name.', 'issuer');
    return save(app, [makeAccount({ ...account, issuer: fields.issuer.input.value, account: fields.account.input.value })]);
  }, fields);
  return { node: form, tick: preview.tick, focus: () => add.focus({ preventScroll: true }) };
}

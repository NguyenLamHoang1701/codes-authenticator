import { h } from '../components/dom.js';
import { field, group, submitting } from '../components/form.js';
import { UserError } from '../core/account.js';
import { passphraseError } from '../storage/encryption.js';
import * as vault from '../storage/vault.js';

/** Two passphrase fields that must match; read() returns the passphrase or throws. */
export function newPassphraseFields(label = 'Passphrase') {
  const passphrase = field({ label, type: 'password', placeholder: 'At least 10 characters', autocomplete: 'new-password' });
  const repeat = field({ label: 'Verify', type: 'password', placeholder: 'Enter it again', autocomplete: 'new-password' });
  return {
    fields: { passphrase, repeat },
    read() {
      const problem = passphraseError(passphrase.input.value);
      if (problem) throw new UserError(problem, 'passphrase');
      if (passphrase.input.value !== repeat.input.value) throw new UserError('The passphrases don’t match.', 'repeat');
      return passphrase.input.value;
    },
  };
}

export function setupView() {
  const { fields, read } = newPassphraseFields();
  const understood = h('input', { type: 'checkbox', required: true });
  const error = h('p', { class: 'error', role: 'alert' });
  const button = h('button', { type: 'submit', class: 'button primary large' }, 'Continue');
  const form = h('form', { class: 'gate' },
    h('img', { src: '../../assets/icons/icon-128.png', alt: '', width: 64, height: 64 }),
    h('h1', {}, 'Welcome to Codes'),
    h('p', { class: 'lead' }, 'Choose a passphrase. It encrypts your codes, and everything stays on this device.'),
    group({}, fields.passphrase.node, fields.repeat.node),
    h('label', { class: 'check' }, understood,
      'I understand that a forgotten passphrase can’t be reset or recovered.'),
    error, button);
  submitting(form, button, error, () => vault.create(read()), fields);
  return { node: form, focus: () => fields.passphrase.input.focus() };
}

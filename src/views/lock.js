import { h } from '../components/dom.js';
import { promptDialog } from '../components/dialog.js';
import { submitting } from '../components/form.js';
import { icon } from '../components/icons.js';
import * as vault from '../storage/vault.js';

export function eraseDialog(message) {
  return promptDialog({
    title: 'Erase All Codes?',
    message: `${message} You could be locked out of accounts whose codes you don’t have elsewhere. Type ERASE to continue.`,
    label: 'ERASE',
    confirm: 'Erase',
    destructive: true,
    check: async (value) => {
      if (value.trim().toUpperCase() !== 'ERASE') return 'Type ERASE to continue.';
      await vault.erase();
      return null;
    },
  });
}

export function lockView() {
  const input = h('input', {
    type: 'password', class: 'boxed', 'aria-label': 'Passphrase', placeholder: 'Passphrase', autocomplete: 'current-password', required: true,
  });
  const error = h('p', { class: 'error', role: 'alert' });
  const button = h('button', { type: 'submit', class: 'button primary large' }, 'Unlock');
  const form = h('form', { class: 'gate' },
    h('span', { class: 'gate-icon' }, icon('lock', 34)),
    h('h1', {}, 'Codes Is Locked'),
    h('p', { class: 'lead' }, 'Enter your passphrase to view your codes.'),
    input, error, button,
    h('button', {
      type: 'button', class: 'text-button',
      onclick: () => eraseDialog('A forgotten passphrase can’t be recovered. You can only erase everything, start over, and restore a backup if you have one.'),
    }, 'Forgot Passphrase?'));
  submitting(form, button, error, async () => {
    try {
      await vault.unlock(input.value);
    } catch (problem) {
      input.select();
      throw problem;
    }
  }, { passphrase: { input } });
  return { node: form, focus: () => input.focus() };
}

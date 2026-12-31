import { accountIcon } from '../components/account-icon.js';
import { h } from '../components/dom.js';
import { confirmDialog, promptDialog } from '../components/dialog.js';
import { actionRow, group, infoRow, navBar } from '../components/form.js';
import { icon } from '../components/icons.js';
import { liveCode } from '../components/live-code.js';
import { UserError } from '../core/account.js';
import * as vault from '../storage/vault.js';

export async function confirmDelete(app, account) {
  const confirmed = await confirmDialog({
    title: `Delete “${account.issuer}”?`,
    message: 'Its setup key is deleted for good. Turn off two-factor authentication on the service first, or you may lose access to your account.',
    confirm: 'Delete',
    destructive: true,
  });
  if (!confirmed) return false;
  return app.attempt(async () => {
    await vault.deleteAccount(account.id);
    await app.refresh();
    return true;
  });
}

/** Asks for the passphrase again before something leaves the vault in readable form. */
export const confirmPassphrase = (title, message, confirm) => promptDialog({
  title, message, confirm, label: 'Passphrase', type: 'password',
  check: async (value) => {
    try {
      await vault.verify(value);
      return null;
    } catch (error) {
      return error instanceof UserError ? error.message : 'Something went wrong. Please try again.';
    }
  },
});

const date = (time) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function detailView(app, { id }) {
  const node = h('div', { class: 'page' });
  let live;

  function draw() {
    const account = app.account(id);
    if (!account) { // Deleted in another window.
      queueMicrotask(app.home);
      live = null;
      return;
    }
    live = liveCode(account, 26);
    const mark = h('span', { class: 'copy-mark' }, icon('copy', 20), icon('check', 20));
    const code = h('button', { type: 'button', class: 'big-code', 'aria-label': 'Copy code', title: 'Copy code' }, live.text, live.ring, mark);
    code.addEventListener('click', async () => {
      if (!(await app.copy(account))) return;
      code.classList.add('copied');
      setTimeout(() => code.classList.remove('copied'), 1500);
    });

    const keyRow = actionRow({
      label: 'Show Setup Key…',
      action: async () => {
        if (!(await confirmPassphrase('Show Setup Key', 'Anyone who sees this key can create your codes. Enter your passphrase to show it.', 'Show'))) return;
        keyRow.replaceWith(h('div', { class: 'setup-key' },
          h('span', { class: 'field-label' }, 'Setup Key'),
          h('code', {}, account.secret.match(/.{1,4}/g).join(' '))));
      },
    });

    node.replaceChildren(
      navBar({
        title: '', back: 'Codes', onBack: app.back,
        action: h('button', { type: 'button', class: 'nav-action', onclick: () => app.go('edit', { id }) }, 'Edit'),
      }),
      h('div', { class: 'page-content' },
        h('div', { class: 'identity' },
          accountIcon(account, 'large'),
          h('h2', {}, account.issuer),
          account.account && h('p', {}, account.account)),
        group({ title: 'Verification Code' }, code),
        group({},
          account.account && infoRow('User Name', account.account),
          infoRow('Algorithm', account.algorithm),
          infoRow('Digits', String(account.digits)),
          infoRow('Refreshes Every', `${account.period} seconds`),
          infoRow('Added', date(account.createdAt)),
          infoRow('Last Used', account.lastUsedAt ? date(account.lastUsedAt) : 'Never')),
        group({},
          actionRow({
            label: account.pinned ? 'Unpin' : 'Pin to Top',
            action: () => app.attempt(() => vault.updateAccount(id, { pinned: !account.pinned })),
          }),
          keyRow),
        group({}, actionRow({
          label: 'Delete Account…', destructive: true,
          action: async () => (await confirmDelete(app, account)) && app.home(),
        }))));
    live.tick(app.now());
  }

  const signature = () => JSON.stringify({ ...app.account(id), lastUsedAt: null });
  let drawn = signature();
  draw();
  return {
    node,
    tick: (now) => live?.tick(now),
    changed() {
      if (signature() === drawn) return;
      drawn = signature();
      draw();
    },
    focus: () => node.querySelector('.big-code')?.focus({ preventScroll: true }),
  };
}

import { canClearClipboard, releaseClearClipboard, requestClearClipboard } from '../core/clipboard.js';
import { h } from '../components/dom.js';
import { confirmDialog } from '../components/dialog.js';
import { actionRow, field, group, navBar, submitting } from '../components/form.js';
import { toast } from '../components/toast.js';
import * as vault from '../storage/vault.js';
import { eraseDialog } from './lock.js';
import { newPassphraseFields } from './setup.js';

export function settingsView(app) {
  const select = (label, name, options, onchange) =>
    field({ label, options, value: String(app.settings[name]), onchange: (e) => onchange(e.target.value, e.target) });

  const theme = select('Appearance', 'theme', [['system', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']],
    (value) => app.set({ theme: value }));

  const autoLock = select('Lock After', 'autoLockMinutes',
    [['1', '1 minute'], ['5', '5 minutes'], ['15', '15 minutes'], ['30', '30 minutes'], ['60', '1 hour'], ['0', 'Browser closes']],
    async (value) => {
      await app.set({ autoLockMinutes: Number(value) });
      await vault.touch();
    });

  const clipboard = select('Clear Clipboard', 'clearClipboardSeconds',
    [['0', 'Never'], ['30', 'After 30 seconds'], ['60', 'After 1 minute'], ['120', 'After 2 minutes']],
    async (value, input) => {
      const seconds = Number(value);
      if (!seconds) {
        await app.set({ clearClipboardSeconds: 0 });
        await releaseClearClipboard();
        return;
      }
      if (!(await canClearClipboard())) {
        const agreed = await confirmDialog({
          title: 'Clear the Clipboard?',
          message: 'Codes will overwrite the clipboard after the time you chose, even if you have copied something else since. It can’t clear clipboard history (Windows+V) or other synced devices, and does nothing if the browser is closed first. Your browser will ask for permission.',
          confirm: 'Continue',
        });
        // Saved first: the browser's question can close the popup. Without permission it has no effect.
        if (agreed) await app.set({ clearClipboardSeconds: seconds });
        if (!agreed || !(await requestClearClipboard())) {
          await app.set({ clearClipboardSeconds: 0 });
          input.value = '0';
          return;
        }
      }
      await app.set({ clearClipboardSeconds: seconds });
    });
  canClearClipboard().then((allowed) => { if (!allowed) clipboard.input.value = '0'; });

  const clock = h('span', { class: 'field-value' });
  const offset = field({
    label: 'Correction (seconds)', type: 'number', min: -300, max: 300, step: 1, value: app.settings.clockOffsetSeconds,
    onchange: (event) => {
      const seconds = Math.max(-300, Math.min(300, Math.round(Number(event.target.value) || 0)));
      event.target.value = seconds;
      app.set({ clockOffsetSeconds: seconds });
    },
  });
  const tick = (now) => { clock.textContent = new Date(now).toLocaleTimeString(); };

  const node = h('div', { class: 'page' },
    navBar({ title: 'Settings', back: 'Codes', onBack: app.back }),
    h('div', { class: 'page-content' },
      group({}, theme.node),
      group({ title: 'Security' }, autoLock.node, clipboard.node,
        actionRow({ label: 'Change Passphrase', chevron: true, action: () => app.go('passphrase') })),
      group({ title: 'Data', note: 'Your codes exist only in this browser profile. Removing the extension deletes them, so keep a backup.' },
        actionRow({ label: 'Backup, Import and Export', chevron: true, action: () => app.openTab('transfer') })),
      group({ title: 'Clock', note: 'Codes depend on the exact time. If services refuse them, set your computer’s clock to update automatically. If you can’t, compare this time with your phone’s and correct the difference here.' },
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Time Used for Codes'), clock), offset.node),
      group({ note: `Codes ${chrome.runtime.getManifest().version}. Works offline: it has no access to websites and never connects to the internet.` },
        actionRow({ label: 'Erase All Codes…', destructive: true, action: () => eraseDialog('This deletes every setup key in this browser and can’t be undone.') }))));
  return { node, tick };
}

export function passphraseView(app) {
  const current = field({ label: 'Current', type: 'password', autocomplete: 'current-password', required: true });
  const { fields, read } = newPassphraseFields('New');
  const save = h('button', { type: 'submit', class: 'nav-action strong' }, 'Change');
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', { class: 'page' },
    navBar({ title: 'Passphrase', back: 'Settings', onBack: app.back, action: save }),
    h('div', { class: 'page-content' },
      group({}, current.node),
      group({ note: 'There is no way to recover a forgotten passphrase. Existing backups keep the passphrase they were made with.' },
        fields.passphrase.node, fields.repeat.node),
      error));
  submitting(form, save, error, async () => {
    const next = read();
    try {
      await vault.changePassphrase(current.input.value, next);
    } catch (problem) {
      if (problem.field === 'passphrase') problem.field = 'current';
      throw problem;
    }
    app.back();
    toast('Passphrase changed');
  }, { current, ...fields });
  return { node: form, focus: () => current.input.focus({ preventScroll: true }) };
}

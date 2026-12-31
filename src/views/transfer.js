// Backup, restore, import, export. Runs in a tab, as file dialogs can close the popup.
import { makeAccount, UserError } from '../core/account.js';
import { parseImport } from '../core/importers.js';
import { toOtpauth } from '../core/otp-parser.js';
import { h } from '../components/dom.js';
import { promptDialog } from '../components/dialog.js';
import { actionRow, group, navBar, submitting } from '../components/form.js';
import { toast } from '../components/toast.js';
import { createBackup, openBackup, readBackup } from '../storage/encryption.js';
import { confirmPassphrase } from './detail.js';
import { newPassphraseFields } from './setup.js';

const MAX_FILE = 5_000_000;

function download(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const today = () => new Date().toLocaleDateString('sv'); // YYYY-MM-DD in local time

/** Accounts in a backup are checked like any other input. */
function restored(entries) {
  const accounts = [];
  let unsupported = 0;
  for (const entry of Array.isArray(entries) ? entries : []) {
    try {
      accounts.push(makeAccount(entry));
    } catch {
      unsupported++;
    }
  }
  if (!accounts.length) throw new UserError('This backup contains no codes.');
  return { accounts, unsupported };
}

export function transferView(app) {
  const { fields, read } = newPassphraseFields('Backup Passphrase');
  const backupError = h('p', { class: 'error', role: 'alert' });
  const backupButton = h('button', { type: 'submit', class: 'button primary large' }, 'Save Backup');
  const backup = h('form', {},
    group({
      title: 'Encrypted Backup',
      note: 'The file can only be opened with this passphrase. Keep it somewhere other than this computer.',
    }, fields.passphrase.node, fields.repeat.node),
    backupError, backupButton);
  submitting(backup, backupButton, backupError, async () => {
    if (!app.accounts.length) throw new UserError('There are no codes to back up yet.');
    download(await createBackup(app.accounts, read()), `codes-backup-${today()}.json`, 'application/json');
    backup.reset();
    toast('Backup saved');
  }, fields);

  const importError = h('p', { class: 'error', role: 'alert' });
  const picker = h('input', { type: 'file', accept: '.json,.txt,.2fas,.codes,application/json,text/plain', hidden: true });
  async function load(file) {
    importError.textContent = '';
    try {
      if (file.size > MAX_FILE) throw new UserError('This file is too large to be an export of codes.');
      const text = await file.text();
      const sealed = readBackup(text);
      let found = null;
      if (!sealed) {
        found = parseImport(text);
      } else {
        await promptDialog({
          title: 'Open Backup', message: 'Enter the passphrase this backup was made with.', confirm: 'Open',
          label: 'Backup passphrase', type: 'password',
          check: async (value) => {
            try {
              found = restored(await openBackup(sealed, value));
              return null;
            } catch (error) {
              return error instanceof UserError ? error.message : 'This backup is damaged.';
            }
          },
        });
      }
      if (found) app.go('confirm', { ...found, part: 1, parts: 1 });
    } catch (error) {
      importError.textContent = error instanceof UserError ? error.message : 'This file couldn’t be read.';
    }
  }
  picker.addEventListener('change', () => {
    const [file] = picker.files;
    picker.value = '';
    if (file) load(file);
  });

  const node = h('div', { class: 'page' },
    navBar({ title: 'Backup and Import', onBack: app.back }),
    h('div', { class: 'page-content' },
      backup,
      group({
        title: 'Restore or Import',
        note: 'Opens Codes backups, lists of otpauth:// links, and unencrypted Aegis and 2FAS exports. For Google Authenticator, scan its export QR code. Codes you already have stay as they are.',
      }, actionRow({ iconName: 'tray', label: 'Choose File…', action: () => picker.click() })),
      picker, importError,
      group({
        title: 'Move to Another App',
        note: 'Saves readable otpauth:// links, which most authenticators can import. Anyone with this file can create your codes, so delete it right after use.',
      }, actionRow({
        label: 'Export Without Encryption…', destructive: true,
        action: async () => {
          if (!app.accounts.length) return toast('There are no codes to export yet');
          if (!(await confirmPassphrase('Export Without Encryption?', 'The file will contain all your setup keys in readable form. Enter your passphrase to save it.', 'Export'))) return;
          download(`${app.accounts.map(toOtpauth).join('\n')}\n`, `codes-export-unencrypted-${today()}.txt`, 'text/plain');
          toast('Export saved. Delete it after use.');
        },
      }))));
  return { node };
}

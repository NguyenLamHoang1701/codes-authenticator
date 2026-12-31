// Backups, locking and the clipboard.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { sleep } from './brave.js';
import { PASS, seed, setUp } from './harness.js';

export default async function ({ browser, open, shot, step, downloads }) {
  const p = await open();
  await setUp(p);
  await seed(p);

  let backup;
  await step('encrypted backup and plain export', async () => {
    await p.click('Sony');
    await p.click('Pin to Top');
    await p.until(`document.body.innerText.includes('Unpin')`);
    await p.click('Codes');
    await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    const tab = await open('?tab#transfer', { width: 900, height: 800, scale: 1 });
    const file = async (pattern) => {
      for (let i = 0; i < 50; i++, await sleep(100)) {
        const name = readdirSync(downloads).find((f) => pattern.test(f));
        if (name) return path.join(downloads, name);
      }
      throw new Error(`No download matching ${pattern}`);
    };
    await tab.fill('Backup Passphrase', 'backup only words');
    await tab.fill('Verify', 'backup only words');
    await shot(tab, '16-transfer');
    await tab.click('Save Backup');
    backup = await file(/^codes-backup.*json$/);
    assert.ok(!readFileSync(backup, 'utf8').includes('JBSW'));
    await tab.click('Export Without Encryption');
    await tab.fill('Passphrase', PASS);
    await tab.click('Export');
    const lines = readFileSync(await file(/unencrypted.*txt$/), 'utf8').trim().split('\n');
    assert.equal(lines.length, 6);
    assert.ok(lines.every((line) => line.startsWith('otpauth://totp/')));
    await tab.close();
  });

  await step('disk holds no readable data; session is separate', async () => {
    const stored = await p.eval('chrome.storage.local.get().then(JSON.stringify)');
    for (const text of ['JBSW', 'GitHub', 'octocat', PASS]) assert.ok(!stored.includes(text), text);
  });

  await step('clipboard is cleared by the background timer', async () => {
    await p.click('Settings');
    await p.select('Clear Clipboard', '30');
    await p.until(`chrome.storage.local.get('settings').then((s) => s.settings.clearClipboardSeconds === 30)`);
    await p.click('Codes');
    await p.click('Copy code for GitHub');
    await p.until(`navigator.clipboard.readText().then((t) => /^\\d{6}$/.test(t))`);
    const alarm = await p.eval(`chrome.alarms.get('clear-clipboard')`);
    assert.ok(alarm.scheduledTime - Date.now() > 25_000);
    await p.eval(`chrome.alarms.create('clear-clipboard', { when: Date.now() + 300 })`);
    await p.until(`navigator.clipboard.readText().then((t) => t.trim() === '')`, 'an empty clipboard');
  });

  await step('auto-lock by the background timer', async () => {
    await p.eval(`chrome.storage.session.set({ lockAt: Date.now() + 300 })`);
    await p.eval(`chrome.alarms.create('auto-lock', { when: Date.now() + 400 })`);
    await p.until(`document.body.innerText.includes('Codes Is Locked')`);
    assert.deepEqual(await p.eval('chrome.storage.session.get()'), {});
    await shot(p, '18-locked');
    await p.fill('Passphrase', 'not the right one');
    await p.key('Enter');
    await p.until(`document.body.innerText.includes('isn’t correct')`);
    await p.fill('Passphrase', PASS);
    await p.key('Enter');
    await p.until(`document.querySelector('.count')?.innerText === '6 verification codes'`);
  });

  await step('change passphrase', async () => {
    await p.click('Settings');
    await p.click('Change Passphrase');
    await p.fill('Current', PASS);
    await p.fill('New', 'a second set of words');
    await p.fill('Verify', 'a second set of words');
    await p.click('Change');
    await p.until(`document.body.innerText.includes('Passphrase changed')`);
    await p.click('Codes');
    await p.click('Lock');
    await p.fill('Passphrase', 'a second set of words');
    await p.click('Unlock');
    await p.until(`document.querySelector('.count')`);
  });

  await step('erase everything, then restore the backup', async () => {
    await p.click('Lock');
    await p.click('Forgot Passphrase');
    await p.fill('ERASE', 'erase');
    await p.click('Erase');
    await p.until(`document.body.innerText.includes('Welcome to Codes')`);
    await p.click('I understand');
    await p.fill('Passphrase', PASS);
    await p.fill('Verify', PASS);
    await p.click('Continue');
    await p.until(`document.body.innerText.includes('No Codes Yet')`);
    const tab = await open('?tab#transfer', { width: 900, height: 800, scale: 1 });
    await tab.until(`document.querySelector('input[type=file]')`);
    const { root: dom } = await tab.send('DOM.getDocument');
    const { nodeId } = await tab.send('DOM.querySelector', { nodeId: dom.nodeId, selector: 'input[type=file]' });
    await tab.send('DOM.setFileInputFiles', { nodeId, files: [backup] });
    await tab.fill('Backup passphrase', 'backup only words');
    await tab.click('Open');
    await tab.click('Add 6 Accounts');
    await tab.until(`document.querySelector('.count')?.innerText === '6 verification codes'`);
    assert.match(await tab.text(), /Pinned/);
    await tab.close();
  });
}

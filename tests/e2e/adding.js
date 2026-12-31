// Set-up and every way to add an account.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { nearby, PASS, QR } from './harness.js';

export default async function ({ open, shot, step, extension }) {
  const SECRET = 'JBSWY3DPEHPK3PXP';
  const p = await open();

  await step('set-up refuses weak and mismatched passphrases', async () => {
    await p.until(`document.body.innerText.includes('Welcome to Codes')`);
    await shot(p, '01-setup');
    await p.click('I understand');
    await p.fill('Passphrase', 'short');
    await p.fill('Verify', 'short');
    await p.click('Continue');
    await p.until(`document.body.innerText.includes('at least 10')`);
    await p.fill('Passphrase', PASS);
    await p.click('Continue');
    await p.until(`document.body.innerText.includes('don’t match')`);
    await p.fill('Verify', PASS);
    await p.click('Continue');
    await p.until(`document.body.innerText.includes('No Codes Yet')`);
    await shot(p, '02-empty');
  });

  await step('manual entry validates, previews and saves', async () => {
    await p.click('Add verification code');
    await shot(p, '03-add');
    await p.click('Enter Setup Key');
    await p.fill('Service', 'Dropbox');
    await p.fill('User Name', 'sam@example.com');
    await p.fill('Setup Key', 'JBSW1111');
    await p.click('Add');
    await p.until(`document.body.innerText.includes('never contain “1”')`);
    await p.fill('Setup Key', 'jbsw y3dp ehpk 3pxp');
    await p.until(`!document.body.innerText.includes('never contain')`, 'the error to go away');
    await p.until(`document.querySelector('.preview .code')?.innerText.match(/\\d/)`);
    await shot(p, '04-manual');
    await p.click('Add');
    await p.until(`document.querySelector('.row-title')?.innerText === 'Dropbox'`);
    assert.ok(nearby().includes((await p.eval(`document.querySelector('.row .code').innerText`)).replace(' ', '')));
  });

  await step('setup links: errors, confirmation, 8 digits, duplicates', async () => {
    const add = async (link) => {
      await p.click('Add verification code');
      await p.click('Paste Setup Link');
      await p.fill('Setup link', link);
      await p.click('Next');
    };
    await add('https://example.com');
    await p.until(`document.body.innerText.includes('isn’t a 2FA setup code')`);
    await p.key('Escape');
    await p.key('Escape');
    for (const [issuer, account] of [['Instagram', 'sam.takes.photos'], ['Live.com', 'sam@example.com'], ['Sony', 'sam@example.com'], ['X (formerly Twitter)', '@samexample']]) {
      await add(`otpauth://totp/${encodeURIComponent(issuer)}:${account}?secret=${SECRET.slice(0, 15)}${issuer[0] === 'X' ? 'A' : issuer[0]}&issuer=${encodeURIComponent(issuer)}${issuer === 'Sony' ? '&digits=8&algorithm=SHA256&period=60' : ''}`);
      if (issuer === 'Sony') {
        await p.until(`document.body.innerText.includes('60 seconds')`);
        await shot(p, '05-confirm');
      }
      await p.click('Add');
      await p.until(`document.querySelector('.count')`);
    }
    await add(`otpauth://totp/Dropbox:sam@example.com?secret=${SECRET}`);
    await p.click('Add');
    await p.until(`document.body.innerText.includes('already in your codes.')`);
    await p.key('Escape');
    await p.key('Escape');
    await p.key('Escape');
    await p.until(`document.querySelector('.count')?.innerText === '5 verification codes'`);
  });

  await step('QR code held in front of the camera', async () => {
    const tab = await open('?tab#scan', { width: 900, height: 800, scale: 1 });
    await tab.until(`document.body.innerText.includes('Confirm')`, 'the camera picture to be read');
    assert.match(await tab.text(), /Current Code/);
    assert.equal(await tab.eval(`document.querySelector('input').value`), 'GitHub');
    await tab.close();
  });

  await step('QR code from a picture file, with the camera refused', async () => {
    const tab = await open('?tab#scan', {
      width: 900, height: 800, scale: 1,
      before: `navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError'))`,
    });
    await tab.until(`document.body.innerText.includes('Camera access is off')`);
    await shot(tab, '06-scan-no-camera');
    const { root: dom } = await tab.send('DOM.getDocument');
    const { nodeId } = await tab.send('DOM.querySelector', { nodeId: dom.nodeId, selector: 'input[type=file]' });
    await tab.send('DOM.setFileInputFiles', { nodeId, files: [path.join(extension, 'assets/icons/icon-128.png')] });
    await tab.until(`document.body.innerText.includes('No QR code was found')`);
    await tab.send('DOM.setFileInputFiles', { nodeId, files: [QR] });
    await tab.until(`document.body.innerText.includes('Confirm')`);
    await tab.click('Add');
    await tab.until(`document.querySelector('.count')?.innerText === '6 verification codes'`);
    await p.until(`document.querySelector('.count')?.innerText === '6 verification codes'`, 'the popup following the tab');
    await tab.close();
  });

  await step('pasted screenshot of a QR code', async () => {
    await p.click('Add verification code');
    await p.eval(`(async () => {
      const bytes = Uint8Array.from(atob('${readFileSync(QR).toString('base64')}'), (c) => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], 'x.png', { type: 'image/png' }));
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }));
    })()`);
    await p.until(`document.body.innerText.includes('Confirm')`);
    assert.match(await p.text(), /already in your codes/);
    await p.key('Escape');
    await p.key('Escape');
  });
}

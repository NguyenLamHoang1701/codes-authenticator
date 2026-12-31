// Account details, editing, deleting, and the clock.
import assert from 'node:assert/strict';
import { sleep } from './brave.js';
import { expected, PASS, seed, setUp } from './harness.js';

export default async function ({ open, shot, step }) {
  const SECRET = 'JBSWY3DPEHPK3PXP';
  const p = await open();
  await setUp(p);
  await seed(p);

  await step('details, setup key behind the passphrase, edit', async () => {
    await p.click('Dropbox');
    await shot(p, '11-detail');
    assert.ok(!(await p.eval('document.documentElement.outerHTML')).includes(SECRET.slice(0, 8)));
    await p.click('Show Setup Key');
    await p.fill('Passphrase', 'wrong');
    await p.click('Show');
    await p.until(`document.body.innerText.includes('isn’t correct')`);
    await p.fill('Passphrase', PASS);
    await p.click('Show');
    await p.until(`document.body.innerText.includes('JBSW Y3DP EHPK 3PXP')`);
    await p.click('Edit');
    await p.fill('Service', 'Dropbox Work');
    await p.fill('Letter or Emoji', '🗂️');
    await p.eval(`document.querySelector('.swatch.color-teal input').click()`);
    await shot(p, '12-edit');
    await p.click('Done');
    await p.until(`document.querySelector('.identity h2')?.innerText === 'Dropbox Work' && document.querySelector('.color-teal')?.innerText === '🗂️'`);
    await p.click('Codes');
  });

  await step('code changes at the period boundary; clock correction works', async () => {
    await p.click('Settings');
    await shot(p, '13-settings');
    await p.fill('Correction (seconds)', '90');
    await p.eval('document.activeElement.blur()');
    await sleep(200);
    await p.click('Codes');
    await sleep(300);
    const code = `[...document.querySelectorAll('.row')].find((r) => r.innerText.includes('GitHub')).querySelector('.code').innerText.replace(' ', '')`;
    const now = Date.now() / 1000;
    assert.ok([expected(now + 90), expected(now + 89)].includes(await p.eval(code)));
    await p.click('Settings');
    // Move to just before a boundary, then watch the code change by itself.
    const offset = 26 - Math.floor(Date.now() / 1000 % 30);
    const corrected = () => Date.now() / 1000 + offset;
    await p.fill('Correction (seconds)', String(offset));
    await p.eval('document.activeElement.blur()');
    await p.click('Codes');
    await p.until(`document.querySelector('.code.urgent') !== null`, 'the last seconds turning red');
    const before = expected(corrected());
    assert.equal(await p.eval(code), before);
    await shot(p, '10b-urgent');
    await sleep((30 - (corrected() % 30)) * 1000 + 250);
    assert.equal(await p.eval(code), expected(corrected()));
    assert.notEqual(await p.eval(code), before);
  });

  await step('delete asks first', async () => {
    await p.click('Live.com');
    await p.click('Delete Account');
    await shot(p, '17-delete');
    await p.click('Cancel');
    await p.click('Delete Account');
    await p.click('Delete');
    await p.until(`document.querySelector('.count')?.innerText === '5 verification codes'`);
  });
}

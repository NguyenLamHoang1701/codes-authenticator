// The extension exactly as shipped, with only its own permissions, in the real toolbar popup.
import assert from 'node:assert/strict';
import { sleep } from './brave.js';
import { nearby, seed, setUp } from './harness.js';

export const small = (context) => run(context, false);
export default (context) => run(context, true);

async function run({ browser, id, open, shot, step }, roomy) {
  const p = await open();
  await setUp(p);
  await seed(p);

  await step('permissions: only storage, alarms and the side panel, the rest on request', async () => {
    assert.deepEqual(await p.eval('chrome.permissions.getAll()'), { origins: [], permissions: ['alarms', 'storage', 'sidePanel'] });
    // An invalid optional permission is refused at once; a valid one waits for the person's answer.
    const asked = p.eval(`chrome.permissions.request({ permissions: ['clipboardWrite', 'offscreen'] }).then(String, (e) => 'refused: ' + e.message)`);
    const answer = await Promise.race([asked.catch(() => 'closed'), sleep(1500).then(() => 'waiting')]);
    assert.ok(!answer.startsWith('refused'), answer);
  });

  let popup;
  await step('toolbar popup: size, codes, copying', async () => {
    const { targetInfos } = await browser.send('Target.getTargets');
    const known = new Set(targetInfos.map((t) => t.targetId));
    const q = await open();
    await q.eval('chrome.action.openPopup()');
    let info;
    for (let i = 0; i < 30 && !info; i++, await sleep(100)) {
      info = (await browser.send('Target.getTargets')).targetInfos.find((t) => !known.has(t.targetId) && t.targetId !== q.targetId && t.url.includes(id));
    }
    assert.ok(info, 'no popup opened');
    popup = await browser.attach(info.targetId);
    await popup.until(`document.querySelectorAll('.row').length === 6`);
    const size = await popup.eval(`[innerWidth, innerHeight]`);
    const corner = await popup.eval(`(({ right, bottom }) => [right, bottom])(document.querySelector('.toolbar').getBoundingClientRect())`);
    assert.deepEqual(corner, size); // Nothing cut off, nothing left over.
    if (roomy) assert.deepEqual(size, [380, 580]);
    else assert.ok(size[1] < 580, 'the small screen should have limited the popup');
    await popup.click('Copy code for GitHub');
    await popup.until(`document.body.innerText.includes('GitHub code copied')`);
    assert.ok(nearby().includes((await popup.eval(`[...document.querySelectorAll('.row')].find((r) => r.innerText.includes('GitHub')).querySelector('.code').innerText`)).replace(' ', '')));
    await shot(popup, roomy ? '20-real-popup' : '21-small-screen');
  });

  await step('side panel: opened from the popup, stays while the page is used', async () => {
    const targets = async () => (await browser.send('Target.getTargets')).targetInfos;
    const find = async (part) => {
      for (let i = 0; i < 40; i++, await sleep(100)) {
        const info = (await targets()).find((t) => t.url.includes(part) && t.url.includes(id));
        if (info) return info;
      }
      throw new Error(`${part} did not open`);
    };
    await popup.click('Keep open');
    const panel = await browser.attach((await find('?panel')).targetId);
    await panel.until(`document.querySelectorAll('.row').length === 6`);
    const popupOpen = async () => (await targets()).some((t) => t.targetId === popup.targetId);
    for (let i = 0; i < 30 && (await popupOpen()); i++) await sleep(100);
    assert.ok(!(await popupOpen()), 'the popup should have closed');
    assert.ok(await panel.eval(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('.toolbar').getBoundingClientRect().bottom === innerHeight`));

    const page = await browser.open('data:text/html,<input autofocus aria-label="Code">');
    await page.fill('Code', '123456');
    assert.equal(await page.eval(`document.querySelector('input').value`), '123456');
    await panel.click('Copy code for GitHub');
    await panel.until(`document.body.innerText.includes('GitHub code copied')`);
    await shot(panel, '22-panel');
  });
}

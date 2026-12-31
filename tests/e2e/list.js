// Finding, copying and ordering codes.
import assert from 'node:assert/strict';
import { nearby, seed, setUp } from './harness.js';

export default async function ({ open, shot, step }) {
  const p = await open();
  await setUp(p);
  await seed(p);

  await step('search, keyboard, copy', async () => {
    await shot(p, '07-list');
    await p.fill('Search codes', 'git octo');
    assert.equal(await p.eval(`document.querySelectorAll('.row').length`), 1);
    await p.eval('navigator.clipboard.writeText("old")');
    await p.key('Enter');
    await p.until(`document.body.innerText.includes('GitHub code copied')`);
    await shot(p, '08-copied');
    assert.ok(nearby().includes(await p.eval('navigator.clipboard.readText()')));
    await p.fill('Search codes', 'zzz');
    await p.until(`document.body.innerText.includes('No Results')`);
    await p.key('Escape');
    await p.until(`document.querySelectorAll('.row').length === 6`);
    await p.key('ArrowDown');
    await p.key('ArrowDown');
    assert.match(await p.eval('document.activeElement.innerText'), /GitHub/);
  });

  await step('sort by recent use, pin', async () => {
    await p.click('Sort');
    await shot(p, '09-menu');
    await p.click('Recently Used');
    await p.until(`document.querySelector('.row-title').innerText === 'GitHub'`);
    await p.click('Sort');
    await p.click('Name');
    await p.until(`document.querySelector('.row-title').innerText === 'Dropbox'`);
    await p.click('Sony');
    await p.click('Pin to Top');
    await p.until(`document.body.innerText.includes('Unpin')`);
    await p.click('Codes');
    await p.until(`document.querySelector('.group-title')?.innerText === 'Pinned' && document.querySelector('.row-title').innerText === 'Sony'`);
    await shot(p, '10-pinned');
  });

  await step('dark mode', async () => {
    await p.click('Settings');
    await p.select('Appearance', 'dark');
    await shot(p, '14-settings-dark');
    await p.click('Codes');
    await shot(p, '15-list-dark');
    await p.click('Settings');
    await p.select('Appearance', 'system');
    await p.click('Codes');
  });
}

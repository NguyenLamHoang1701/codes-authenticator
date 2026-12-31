// Drives a real, separate Brave (or Chrome) with a throwaway profile over the DevTools pipe.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CANDIDATES = [
  process.env.BRAVE_PATH,
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/brave-browser',
];
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function launch(flags = []) {
  const binary = CANDIDATES.find((file) => file && existsSync(file));
  if (!binary) throw new Error('Brave was not found. Set BRAVE_PATH.');
  const profile = mkdtempSync(path.join(tmpdir(), 'codes-e2e-'));
  const child = spawn(binary, [
    '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-component-update', ...flags, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });

  const pending = new Map();
  const listeners = new Set();
  let id = 0;
  let buffer = Buffer.alloc(0);
  child.stdio[4].on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (let end; (end = buffer.indexOf(0)) >= 0; buffer = buffer.subarray(end + 1)) {
      const message = JSON.parse(buffer.subarray(0, end));
      if (message.id) {
        const { resolve, reject, method } = pending.get(message.id);
        pending.delete(message.id);
        message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result);
      } else {
        for (const listener of listeners) listener(message);
      }
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject, method });
    child.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  });

  async function attach(targetId) {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const problems = [];
    const requests = [];
    const page = {
      targetId, sessionId, problems, requests,
      send: (method, params) => send(method, params, sessionId),
      async eval(expression) {
        const r = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}\n  in ${expression}`);
        return r.result.value;
      },
      async until(expression, what = expression) {
        for (let i = 0; i < 100; i++) {
          if (await page.eval(expression).catch(() => false)) return; // Fails while a page is loading.
          await sleep(60);
        }
        throw new Error(`Timed out waiting for: ${what}\nOn screen: ${await page.eval('document.body.innerText')}`);
      },
      /** Clicks the visible button, link or label with this text or accessible name. */
      async click(name) {
        const find = `[...document.querySelectorAll('button, label, summary')].filter((e) => e.checkVisibility() && !e.matches(':disabled'))
          .filter((e, _, all) => !document.querySelector('dialog[open]') || e.closest('dialog'))
          .find((e) => (e.getAttribute('aria-label') ?? e.innerText).trim().startsWith(${JSON.stringify(name)}))`;
        await page.until(`Boolean(${find})`, `button “${name}”`);
        const box = await page.eval(`(() => { const e = ${find}; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
        for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...box, button: 'left', clickCount: 1 });
      },
      async fill(label, text) {
        const find = `[...document.querySelectorAll('input, textarea')].find((e) => e.checkVisibility() && (e.getAttribute('aria-label') ?? e.labels?.[0]?.innerText)?.trim() === ${JSON.stringify(label)})`;
        await page.until(`Boolean(${find})`, `field “${label}”`);
        await page.eval(`${find}.focus(); ${find}.select()`);
        await page.key('Delete');
        await page.send('Input.insertText', { text });
      },
      async select(label, value) {
        await page.eval(`(() => { const e = [...document.querySelectorAll('select')].find((s) => s.labels[0].innerText === ${JSON.stringify(label)}); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      },
      async key(key) {
        const code = { Enter: 13, Escape: 27, Delete: 46, ArrowDown: 40, ArrowUp: 38 }[key];
        await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code, text: key === 'Enter' ? '\r' : undefined });
        await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code });
      },
      text: () => page.eval('document.body.innerText'),
      async shot(file) {
        const { writeFileSync } = await import('node:fs');
        await sleep(450);
        const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(file, Buffer.from(data, 'base64'));
      },
      close: () => send('Target.closeTarget', { targetId }),
    };
    listeners.add((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Log.entryAdded') problems.push(m.params.entry.text);
      if (m.method === 'Runtime.consoleAPICalled') problems.push(`console: ${JSON.stringify(m.params.args)}`);
      if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
    });
    for (const domain of ['Runtime', 'Log', 'Page', 'Network']) await page.send(`${domain}.enable`);
    return page;
  }

  return {
    send, attach,
    async open(url, { width = 380, height = 580, scale = 2, before } = {}) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const page = await attach(targetId);
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
      await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
      if (before) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: before });
      await page.send('Page.navigate', { url });
      await sleep(300);
      return page;
    },
    async close() {
      const gone = new Promise((resolve) => child.once('exit', resolve));
      await send('Browser.close').catch(() => {});
      await Promise.race([gone, sleep(4000)]);
      child.kill();
      await sleep(300);
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    },
  };
}

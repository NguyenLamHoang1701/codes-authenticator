// Shared parts of the end-to-end scenarios. Each scenario gets its own browser, profile and files.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './brave.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const PASS = 'correct horse battery';
// otpauth://totp/GitHub:octocat?secret=JBSWY3DPEHPK3PXP&issuer=GitHub, as a picture and as rows of modules.
export const QR = path.join(root, 'tests/e2e/qr.png');
const QR_ROWS = readFileSync(path.join(root, 'tests/e2e/qr.txt'), 'utf8').trim().split(/\s+/);

/** Independent TOTP for that secret, to check the codes on screen. */
export function expected(seconds) {
  const message = Buffer.alloc(8);
  message.writeUInt32BE(Math.floor(seconds / 30), 4);
  const mac = createHmac('sha1', Buffer.from([72, 101, 108, 108, 111, 33, 222, 173, 190, 239])).update(message).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export const nearby = () => [-1, 0, 1].map((step) => expected(Date.now() / 1000 + step * 30));

/** A short video of the QR code for the browser's fake camera (Y4M: raw brightness, then flat colour). */
function cameraFile(file) {
  const [width, height, cell] = [640, 480, 9];
  const frame = Buffer.alloc((width * height * 3) / 2, 128);
  const [left, top] = [(width - QR_ROWS.length * cell) >> 1, (height - QR_ROWS.length * cell) >> 1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      frame[y * width + x] = QR_ROWS[Math.floor((y - top) / cell)]?.[Math.floor((x - left) / cell)] === '1' ? 30 : 215;
    }
  }
  const one = Buffer.concat([Buffer.from('FRAME\n'), frame]);
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420\n`), one, one]));
}

export async function setUp(page) {
  await page.click('I understand');
  await page.fill('Passphrase', PASS);
  await page.fill('Verify', PASS);
  await page.click('Continue');
  await page.until(`document.body.innerText.includes('No Codes Yet')`);
}

export async function seed(page) {
  await page.eval(`Promise.all([import('/src/storage/vault.js'), import('/src/core/account.js')]).then(([vault, { makeAccount }]) => vault.addAccounts([
    { issuer: 'Dropbox', account: 'sam@example.com', secret: 'JBSWY3DPEHPK3PXP' },
    { issuer: 'GitHub', account: 'octocat', secret: 'JBSWY3DPEHPK3PXP' },
    { issuer: 'Instagram', account: 'sam.takes.photos', secret: 'JBSWY3DPEHPK3PXI' },
    { issuer: 'Live.com', account: 'sam@example.com', secret: 'JBSWY3DPEHPK3PXL' },
    { issuer: 'Sony', account: 'sam@example.com', secret: 'JBSWY3DPEHPK3PXS', digits: 8, algorithm: 'SHA256', period: 60 },
    { issuer: 'X (formerly Twitter)', account: '@samexample', secret: 'JBSWY3DPEHPK3PXA' },
  ].map((a) => makeAccount(a))))`);
  await page.until(`document.querySelector('.count')?.innerText === '6 verification codes'`);
}

const STOCK = ['stock', 'small']; // Run with the manifest exactly as shipped.

/** Runs one scenario; returns its log and whether it passed. */
export async function runScenario(name, scenario, { shots }) {
  const log = [];
  const pages = [];
  const work = mkdtempSync(path.join(tmpdir(), 'codes-ext-'));
  const extension = path.join(work, 'extension');
  const downloads = path.join(work, 'downloads');
  mkdirSync(downloads);
  for (const item of ['manifest.json', 'src', 'assets']) cpSync(path.join(root, item), path.join(extension, item), { recursive: true });
  if (!STOCK.includes(name)) {
    // Nobody can answer permission questions here, so this copy has the optional ones granted.
    const file = path.join(extension, 'manifest.json');
    const manifest = JSON.parse(readFileSync(file));
    manifest.permissions.push(...manifest.optional_permissions);
    delete manifest.optional_permissions;
    writeFileSync(file, JSON.stringify(manifest));
  }
  const video = path.join(work, 'camera.y4m');
  cameraFile(video);

  let browser;
  let passed = true;
  try {
    browser = await launch(['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`,
      `--screen-info={${name === 'small' ? '800x600' : '1600x1000'}}`]);
    const { id } = await browser.send('Extensions.loadUnpacked', { path: extension });
    // For the tests to look at the clipboard; the extension itself only ever writes to it.
    await browser.send('Browser.grantPermissions', { origin: `chrome-extension://${id}`, permissions: ['clipboardReadWrite'] });
    await scenario({
      browser, id, extension, downloads,
      open: async (suffix = '', size) => {
        const page = await browser.open(`chrome-extension://${id}/src/popup/index.html${suffix}`, size);
        pages.push(page);
        return page;
      },
      shot: (page, file) => shots && page.shot(path.join(shots, `${file}.png`)),
      step: async (title, run) => {
        try {
          await run();
        } catch (error) {
          error.message = `${title}: ${error.message}`;
          throw error;
        }
        log.push(`  ✔ ${title}`);
      },
    });
    assert.equal(await pages[0].eval(`fetch('https://example.com').then(() => 'reached', () => 'blocked')`), 'blocked');
    const outside = pages.flatMap((page) => page.requests).filter((u) => !/^(chrome-extension|blob|data|about):/.test(u) && u !== 'https://example.com/');
    assert.deepEqual(outside, [], 'requests to the network');
    assert.deepEqual(pages.flatMap((page) => page.problems).filter((t) => !t.includes('example.com')), [], 'console output');
    log.push('  ✔ no network access, console output or errors');
  } catch (error) {
    passed = false;
    log.push(`  ✖ ${error.stack}`, ...pages.flatMap((page) => page.problems));
    if (shots && pages.length) await pages.at(-1).shot(path.join(shots, `failure-${name}.png`)).catch(() => {});
  } finally {
    await browser?.close();
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return { name, passed, log };
}

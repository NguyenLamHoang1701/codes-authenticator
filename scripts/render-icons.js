// Renders assets/icons/icon.svg to the PNG sizes in the manifest, using Brave.
import { readFileSync, writeFileSync } from 'node:fs';
import { launch } from '../tests/e2e/brave.js';

const folder = new URL('../assets/icons/', import.meta.url);
const svg = readFileSync(new URL('icon.svg', folder)).toString('base64');
const browser = await launch();
const page = await browser.open('about:blank');
for (const size of [16, 32, 48, 128]) {
  const data = await page.eval(`(async () => {
    const image = new Image();
    image.src = 'data:image/svg+xml;base64,${svg}';
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = ${size};
    canvas.getContext('2d').drawImage(image, 0, 0, ${size}, ${size});
    return canvas.toDataURL('image/png').split(',')[1];
  })()`);
  writeFileSync(new URL(`icon-${size}.png`, folder), Buffer.from(data, 'base64'));
}
await browser.close();

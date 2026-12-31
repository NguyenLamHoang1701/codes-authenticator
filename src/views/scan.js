import { UserError } from '../core/account.js';
import { parseSetupText } from '../core/otp-parser.js';
import { decodeImageFile, startCamera } from '../core/qr-scanner.js';
import { h } from '../components/dom.js';
import { navBar } from '../components/form.js';
import { acceptDrops } from './add.js';

export function scanView(app) {
  const video = h('video', { playsinline: true, 'aria-label': 'Camera picture' });
  video.muted = true;
  const status = h('p', { class: 'scan-status', role: 'status' }, 'Starting the camera…');
  const error = h('p', { class: 'error', role: 'alert' });
  const retry = h('button', { type: 'button', class: 'button', hidden: true, onclick: start }, 'Try Camera Again');
  const picker = h('input', { type: 'file', accept: 'image/*', hidden: true });
  picker.addEventListener('change', async () => {
    const [file] = picker.files;
    picker.value = '';
    if (!file) return;
    error.textContent = '';
    try {
      accept(await decodeImageFile(file));
    } catch (problem) {
      error.textContent = problem instanceof UserError ? problem.message : 'This picture couldn’t be read.';
    }
  });

  let stop = null;
  let closed = false;
  function accept(text) {
    if (closed) return;
    app.go('confirm', parseSetupText(text));
  }

  async function start() {
    retry.hidden = true;
    frame.classList.remove('off');
    status.textContent = 'Starting the camera…';
    try {
      const end = await startCamera(video, (text) => {
        try {
          accept(text);
        } catch (problem) {
          status.textContent = problem.message; // Some other QR code: keep looking.
        }
      });
      if (closed) return end();
      stop = end;
      status.textContent = 'Hold the QR code in front of the camera.';
    } catch (problem) {
      frame.classList.add('off');
      status.textContent = problem.message;
      retry.hidden = false;
    }
  }

  const frame = h('div', { class: 'viewfinder' }, video, h('span', { class: 'guides' }));
  const node = h('div', { class: 'page' },
    navBar({ title: 'Scan QR Code', onBack: app.back }),
    h('div', { class: 'page-content scan' }, frame, status, retry,
      h('button', { type: 'button', class: 'button', onclick: () => picker.click() }, 'Choose Picture…'), picker,
      error,
      h('p', { class: 'note' }, 'You can also drop a picture here, or paste a screenshot. Pictures are read on this device and never stored.')));
  const undo = acceptDrops(app, node, (message) => { error.textContent = message; });
  start();
  return {
    node,
    destroy() {
      closed = true;
      stop?.();
      undo();
    },
  };
}

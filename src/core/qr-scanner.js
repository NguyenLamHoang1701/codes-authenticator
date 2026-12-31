// Finds QR codes in camera frames and pictures. Everything is decoded locally by jsQR.
import '../vendor/jsQR.js';
import { UserError } from './account.js';

const jsQR = globalThis.jsQR;

function draw(source, width, height, canvas = new OffscreenCanvas(1, 1), margin = 0) {
  canvas.width = Math.round(width) + 2 * margin;
  canvas.height = Math.round(height) + 2 * margin;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff'; // Transparent pictures would otherwise turn black.
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, margin, margin, Math.round(width), Math.round(height));
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

const read = (image, inversionAttempts) => jsQR(image.data, image.width, image.height, { inversionAttempts })?.data || null;

export async function decodeImageFile(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new UserError('This file isn’t a picture that can be opened.');
  }
  try {
    // The margin helps with codes cropped right to their edge. Small codes read better enlarged,
    // photos of screens better reduced.
    const longest = Math.max(bitmap.width, bitmap.height);
    for (const size of new Set([Math.min(longest, 2000), Math.min(longest, 1000), Math.min(longest * 2, 2400), 500])) {
      const scale = size / longest;
      const text = read(draw(bitmap, bitmap.width * scale, bitmap.height * scale, undefined, 24), 'attemptBoth');
      if (text) return text;
    }
  } finally {
    bitmap.close();
  }
  throw new UserError('No QR code was found in this picture. Try a sharper one, cropped closer to the code.');
}

const CAMERA_ERRORS = {
  NotAllowedError: 'Camera access is off. Allow it with the camera icon in the address bar, or choose a picture instead.',
  NotFoundError: 'No camera was found. Choose a picture of the QR code instead.',
  NotReadableError: 'The camera is in use by another app. Close that app and try again.',
};

/** Shows the camera in `video` and reports each QR code seen. Returns a function that turns it off. */
export async function startCamera(video, onResult) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (error) {
    throw new UserError(CAMERA_ERRORS[error.name] ?? 'The camera couldn’t be started. Choose a picture instead.');
  }
  let timer;
  let stopped = false;
  const canvas = new OffscreenCanvas(1, 1);
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  };
  const scan = () => {
    if (stopped) return;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth) {
      const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
      const text = read(draw(video, video.videoWidth * scale, video.videoHeight * scale, canvas), 'dontInvert');
      if (text) onResult(text);
    }
    timer = setTimeout(scan, 120);
  };
  video.srcObject = stream;
  await video.play().catch(() => {}); // Interrupted when the view closes at once.
  scan();
  return stop;
}

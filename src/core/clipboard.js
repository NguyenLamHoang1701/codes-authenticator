// Copying, and the optional clean-up afterwards.
export const CLIPBOARD_ALARM = 'clear-clipboard';
const PERMISSIONS = { permissions: ['clipboardWrite', 'offscreen'] };

export const canClearClipboard = () => chrome.permissions.contains(PERMISSIONS);
export const requestClearClipboard = () => chrome.permissions.request(PERMISSIONS);
export const releaseClearClipboard = () => chrome.permissions.remove(PERMISSIONS);

export async function copyText(text, clearAfterSeconds = 0) {
  await navigator.clipboard.writeText(text);
  if (clearAfterSeconds && (await canClearClipboard())) {
    await chrome.alarms.create(CLIPBOARD_ALARM, { when: Date.now() + clearAfterSeconds * 1000 });
  }
}

/** A service worker has no clipboard, so a short-lived hidden page does the work as it loads. */
export async function clearClipboard() {
  if (!(await canClearClipboard())) return;
  await chrome.offscreen.createDocument({
    url: 'src/offscreen/clipboard.html',
    reasons: ['CLIPBOARD'],
    justification: 'Clear a copied verification code from the clipboard.',
  });
  await chrome.offscreen.closeDocument();
}

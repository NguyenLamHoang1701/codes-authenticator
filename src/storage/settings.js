// Preferences. Not secret, and needed before unlocking, so they are stored unencrypted.
import { disk } from './database.js';

export const DEFAULTS = {
  theme: 'system',      // system | light | dark
  sort: 'name',         // name | recent
  autoLockMinutes: 5,   // 0 = when the browser closes
  clearClipboardSeconds: 0, // 0 = off
  clockOffsetSeconds: 0,
};

export async function loadSettings() {
  return { ...DEFAULTS, ...(await disk.get('settings')) };
}

export async function saveSettings(patch) {
  return navigator.locks.request('settings', async () => {
    const settings = { ...(await loadSettings()), ...patch };
    await disk.set('settings', settings);
    return settings;
  });
}

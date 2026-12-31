// Runs only for two timers: auto-lock, and clearing the clipboard after the popup has closed.
import { LOCK_ALARM, lockIfDue } from './storage/vault.js';
import { CLIPBOARD_ALARM, clearClipboard } from './core/clipboard.js';

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === LOCK_ALARM) return lockIfDue();
  if (alarm.name === CLIPBOARD_ALARM) return clearClipboard();
});

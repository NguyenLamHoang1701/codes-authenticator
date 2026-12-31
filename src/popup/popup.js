// Entry point: state, navigation and the one-second clock. The same page runs as the popup, as the
// side panel and, for the camera and file dialogs (which would close a popup), as a tab.
import { UserError } from '../core/account.js';
import { copyText } from '../core/clipboard.js';
import { toast } from '../components/toast.js';
import { onStorageChange } from '../storage/database.js';
import { loadSettings, saveSettings } from '../storage/settings.js';
import * as vault from '../storage/vault.js';
import { setupView } from '../views/setup.js';
import { lockView } from '../views/lock.js';
import { listView } from '../views/list.js';
import { detailView } from '../views/detail.js';
import { editView } from '../views/edit.js';
import { addView, confirmView, linkView, manualView } from '../views/add.js';
import { scanView } from '../views/scan.js';
import { settingsView, passphraseView } from '../views/settings.js';
import { transferView } from '../views/transfer.js';

const VIEWS = {
  list: listView, detail: detailView, edit: editView,
  add: addView, manual: manualView, link: linkView, confirm: confirmView, scan: scanView,
  settings: settingsView, passphrase: passphraseView, transfer: transferView,
};
// Reachable from the popup through a link; anything else in the address is ignored.
const TAB_ROUTES = ['add', 'scan', 'manual', 'settings', 'transfer'];

const root = document.getElementById('app');
let view = null;
let gate = null; // 'new' | 'locked' while the vault is closed
let stack = [];

function show(next, motion) {
  view?.destroy?.();
  view = next;
  next.node.classList.add('view', `enter-${motion}`);
  root.replaceChildren(next.node);
  next.tick?.(app.now());
  next.focus?.();
}

function render(motion) {
  const [name, params] = stack.at(-1);
  show(VIEWS[name](app, params), motion);
}

const app = {
  accounts: [],
  settings: null,
  isTab: document.documentElement.dataset.mode === 'tab',
  isPopup: document.documentElement.dataset.mode === 'popup',

  now: () => Date.now() + app.settings.clockOffsetSeconds * 1000,
  account: (id) => app.accounts.find((a) => a.id === id),

  go(name, params = {}) {
    stack.push([name, params]);
    render('push');
  },
  back() {
    if (stack.length > 1) stack.pop();
    render('pop');
  },
  home() {
    stack = [['list', {}]];
    render('pop');
  },
  openTab(route) {
    if (app.isTab) return app.go(route);
    chrome.tabs.create({ url: chrome.runtime.getURL(`src/popup/index.html?tab#${route}`) });
    if (app.isPopup) window.close();
  },
  /** A popup closes as soon as the page is clicked; the side panel stays until it is closed. */
  async keepOpen() {
    try {
      await chrome.sidePanel.open({ windowId: (await chrome.windows.getCurrent()).id });
      window.close();
    } catch {
      toast('The side panel couldn’t be opened');
    }
  },

  async refresh() {
    app.accounts = await vault.readAccounts();
  },
  async set(patch) {
    app.settings = await saveSettings(patch);
    applyTheme();
  },

  /** Copies the account's current code. Returns whether it worked. */
  async copy(account) {
    const { totp } = await import('../core/totp.js');
    try {
      await copyText(await totp(account, app.now()), app.settings.clearClipboardSeconds);
    } catch {
      toast('The code couldn’t be copied');
      return false;
    }
    toast(`${account.issuer} code copied`);
    vault.updateAccount(account.id, { lastUsedAt: Date.now() }).catch(() => {}); // Locked or deleted meanwhile.
    return true;
  },

  /** For actions outside forms: says what went wrong. */
  async attempt(task) {
    try {
      return await task();
    } catch (error) {
      toast(error instanceof UserError ? error.message : 'Something went wrong. Please try again.');
      return undefined;
    }
  },
  enter,
};

function applyTheme() {
  document.documentElement.dataset.theme = app.settings.theme;
  localStorage.setItem('theme', app.settings.theme);
}

/** Shows what the vault's state calls for: set-up, lock screen, or the app. */
async function enter() {
  const state = await vault.status();
  if (state !== 'unlocked') {
    if (gate === state) return;
    gate = state;
    app.accounts = [];
    for (const dialog of document.querySelectorAll('dialog, .menu')) dialog.remove();
    show(state === 'new' ? setupView(app) : lockView(app), 'fade');
    return;
  }
  if (!gate && stack.length) return;
  await app.refresh();
  gate = null;
  const route = location.hash.slice(1);
  stack = [['list', {}]];
  if (TAB_ROUTES.includes(route)) stack.push([route, {}]);
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  render('fade');
}

onStorageChange(async (area, changes) => {
  if (area === 'session' && 'key' in changes) await enter();
  if (area === 'local' && changes.settings) {
    app.settings = await loadSettings();
    applyTheme();
    if (!gate) view?.changed?.();
  }
  if (area === 'local' && changes.vault) {
    if (!changes.vault.newValue || !changes.vault.oldValue) return enter();
    if (gate) return;
    try {
      await app.refresh();
      view?.changed?.();
    } catch { /* Locked meanwhile; the session change shows that. */ }
  }
});

function tick() {
  view?.tick?.(app.now());
  setTimeout(tick, 1000 - (app.now() % 1000));
}

let touched = 0;
function activity() {
  if (gate || Date.now() - touched < 5000) return;
  touched = Date.now();
  vault.status().then((state) => (state === 'unlocked' ? vault.touch() : enter()));
}
for (const type of ['pointerdown', 'keydown', 'wheel']) addEventListener(type, activity, { passive: true, capture: true });

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) enter();
});

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || gate || document.querySelector('dialog, .menu')) return;
  if (event.key === 'Escape' && stack.length > 1) {
    event.preventDefault(); // Go back instead of closing the popup.
    app.back();
  } else {
    view?.key?.(event);
  }
});

app.settings = await loadSettings();
applyTheme();
await enter();
activity();
tick();

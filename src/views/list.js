import { searchAccounts, sortAccounts } from '../core/account.js';
import { accountItem } from '../components/account-item.js';
import { h } from '../components/dom.js';
import { icon } from '../components/icons.js';
import { openMenu } from '../components/menu.js';
import { searchField } from '../components/search.js';
import * as vault from '../storage/vault.js';
import { confirmDelete } from './detail.js';

export function listView(app) {
  let items = new Map();
  let visible = [];
  let query = '';
  let drawn = '';

  const search = searchField({
    onInput: (value) => {
      query = value;
      arrange();
    },
    onEnter: () => query.trim() && items.get(visible[0]?.id)?.copy(),
  });
  const content = h('div', { class: 'list-content' });
  const count = h('p', { class: 'count', role: 'status' });

  const button = (label, name, action) =>
    h('button', { type: 'button', class: 'icon-button', 'aria-label': label, title: label, onclick: action }, icon(name, 22));
  const setSort = (sort) => app.set({ sort }).then(draw);
  const sortButton = button('Sort', 'sort', () => openMenu(sortButton, [
    { label: 'Name', checked: app.settings.sort === 'name', action: () => setSort('name') },
    { label: 'Recently Used', checked: app.settings.sort === 'recent', action: () => setSort('recent') },
  ]));

  const node = h('div', { class: 'list-view' },
    h('header', { class: 'list-header' },
      h('div', { class: 'title-line' },
        h('h1', {}, 'Codes'),
        app.isPopup && button('Keep open beside the page', 'panel', app.keepOpen),
        button('Lock', 'lock', () => vault.lock()),
        button('Settings', 'settings', () => app.go('settings'))),
      search.node,
      h('p', { class: 'description' }, 'Your verification codes are available here.')),
    content,
    h('footer', { class: 'toolbar' }, sortButton, count, button('Add verification code', 'plus', () => app.go('add'))));

  const menu = (account, event) => openMenu(event, [
    { label: 'Copy Code', action: () => items.get(account.id)?.copy() },
    { label: account.pinned ? 'Unpin' : 'Pin', action: () => app.attempt(() => vault.updateAccount(account.id, { pinned: !account.pinned })) },
    { label: 'Edit…', action: () => app.go('edit', { id: account.id }) },
    null,
    { label: 'Delete…', destructive: true, action: () => confirmDelete(app, account) },
  ]);

  /** Rebuilds the rows after accounts changed. */
  function draw() {
    items = new Map(app.accounts.map((account) => [account.id, accountItem(account, {
      onOpen: () => app.go('detail', { id: account.id }), onCopy: app.copy, onMenu: menu,
    })]));
    const total = app.accounts.length;
    count.textContent = `${total} verification code${total === 1 ? '' : 's'}`;
    search.node.hidden = total === 0;
    sortButton.disabled = total < 2;
    drawn = signature();
    arrange();
  }

  /** Puts the rows matching the search on screen. */
  function arrange() {
    const found = sortAccounts(searchAccounts(app.accounts, query), app.settings.sort);
    const pinned = found.filter((a) => a.pinned);
    const others = found.filter((a) => !a.pinned);
    visible = [...pinned, ...others];
    const section = (title, accounts) => accounts.length > 0 && h('section', { class: 'group' },
      title && h('h2', { class: 'group-title' }, title),
      h('ul', { class: 'card' }, accounts.map((a) => items.get(a.id).node)));

    if (!app.accounts.length) {
      content.replaceChildren(h('div', { class: 'empty' },
        h('span', { class: 'empty-icon' }, icon('qr', 40)),
        h('h2', {}, 'No Codes Yet'),
        h('p', {}, 'Add an account by scanning the QR code shown when you turn on two-factor authentication.'),
        h('button', { type: 'button', class: 'button primary', onclick: () => app.go('add') }, 'Add Verification Code')));
    } else if (!visible.length) {
      content.replaceChildren(h('div', { class: 'empty' },
        h('h2', {}, 'No Results'), h('p', {}, `Nothing matches “${query.trim()}”.`)));
    } else {
      content.replaceChildren(...[section('Pinned', pinned), section(pinned.length ? 'All' : '', others)].filter(Boolean));
    }
    tick(app.now());
  }

  function tick(now) {
    for (const account of visible) items.get(account.id).tick(now);
  }

  // Copying a code changes only "last used". Rows must not jump around under the pointer for that.
  const signature = () => JSON.stringify(
    [app.settings.sort, app.settings.clockOffsetSeconds, app.accounts.map(({ lastUsedAt, ...rest }) => rest)]);

  draw();
  return {
    node,
    tick,
    changed: () => signature() !== drawn && draw(),
    focus: () => app.accounts.length && search.input.focus({ preventScroll: true }),
    key(event) {
      if (event.key === '/' || (event.key === 'f' && (event.ctrlKey || event.metaKey))) {
        if (document.activeElement === search.input && event.key === '/') return;
        event.preventDefault();
        search.input.select();
        return;
      }
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const active = document.activeElement;
      const column = active.classList.contains('row-code') ? '.row-code' : '.row-main';
      const targets = [...content.querySelectorAll(column)];
      const at = targets.indexOf(active);
      if (at === 0 && step < 0) search.input.focus();
      else if (at >= 0 || step > 0) targets[Math.min(at + step, targets.length - 1)]?.focus();
    },
  };
}

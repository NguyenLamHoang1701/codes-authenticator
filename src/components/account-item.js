import { accountIcon } from './account-icon.js';
import { h } from './dom.js';
import { icon } from './icons.js';
import { liveCode } from './live-code.js';

/** One row of the list: opens the details on the left, copies the code on the right. */
export function accountItem(account, { onOpen, onCopy, onMenu }) {
  const live = liveCode(account);
  const name = account.account ? `${account.issuer}, ${account.account}` : account.issuer;

  const mark = h('span', { class: 'copy-mark' }, icon('copy', 18), icon('check', 18));
  const copy = h('button', { type: 'button', class: 'row-code', 'aria-label': `Copy code for ${name}`, title: 'Copy code' },
    live.text, live.ring, mark);
  copy.addEventListener('click', async () => {
    if (!(await onCopy(account))) return;
    copy.classList.add('copied');
    setTimeout(() => copy.classList.remove('copied'), 1500);
  });

  const node = h('li', { class: 'row', 'data-id': account.id },
    h('button', { type: 'button', class: 'row-main', 'aria-label': `${name}, details`, onclick: () => onOpen(account) },
      accountIcon(account),
      h('span', { class: 'row-text' },
        h('span', { class: 'row-title' }, account.issuer),
        account.account && h('span', { class: 'row-subtitle' }, account.account))),
    copy);
  node.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    onMenu(account, event);
  });
  return { node, tick: live.tick, copy: () => copy.click() };
}

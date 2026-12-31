import { h } from './dom.js';
import { icon } from './icons.js';

/** Pop-up menu at an element or pointer event. Items: { label, checked?, destructive?, action } or null for a line. */
export function openMenu(at, items) {
  const opener = document.activeElement;
  const buttons = [];
  const menu = h('div', { class: 'menu', role: 'menu', popover: 'auto' }, items.map((item) => {
    if (!item) return h('hr');
    const button = h('button', {
      type: 'button', role: item.checked === undefined ? 'menuitem' : 'menuitemradio',
      'aria-checked': item.checked === undefined ? null : String(item.checked),
      class: item.destructive ? 'destructive' : null, tabindex: '-1',
      onclick: () => {
        menu.hidePopover();
        item.action();
      },
    }, h('span', { class: 'menu-check' }, item.checked ? icon('check', 15) : ''), item.label);
    buttons.push(button);
    return button;
  }));
  menu.addEventListener('keydown', (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === 'Tab') menu.hidePopover();
    if (!step) return;
    event.preventDefault();
    buttons.at((buttons.indexOf(document.activeElement) + step) % buttons.length).focus();
  });
  menu.addEventListener('toggle', (event) => {
    if (event.newState !== 'closed') return;
    if (menu.contains(document.activeElement) || document.activeElement === document.body) opener?.focus();
    menu.remove();
  });

  document.body.append(menu);
  menu.showPopover();
  const box = at instanceof Element ? at.getBoundingClientRect() : null;
  const byKeyboard = !box && !at.clientX && !at.clientY;
  const from = byKeyboard ? at.target.getBoundingClientRect() : box;
  const x = from ? from.left : at.clientX;
  const y = from ? from.bottom + 4 : at.clientY;
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - width - 8))}px`;
  menu.style.top = `${Math.max(8, y + height > innerHeight - 8 ? (from ? from.top - 4 : y) - height : y)}px`;
  buttons[0].focus();
}

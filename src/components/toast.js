import { h } from './dom.js';

let region;
let timer;

/** Short confirmation at the bottom, also read out by screen readers. */
export function toast(message) {
  region ??= document.body.appendChild(h('div', { class: 'toast', role: 'status' }));
  region.textContent = message;
  region.classList.add('visible');
  clearTimeout(timer);
  timer = setTimeout(() => region.classList.remove('visible'), 2200);
}

import { counterAt, formatCode, totp } from '../core/totp.js';
import { countdown } from './countdown.js';
import { h } from './dom.js';

/** An account's current code and its ring, refreshed by tick(). */
export function liveCode(account, ringSize) {
  const text = h('span', { class: 'code' }, formatCode('–'.repeat(account.digits)));
  const ring = countdown(account.period, ringSize);
  let counter = null;
  return {
    text,
    ring: ring.node,
    tick(now) {
      ring.update(now);
      text.classList.toggle('urgent', ring.node.classList.contains('urgent'));
      const current = counterAt(now, account.period);
      if (current === counter) return;
      counter = current;
      totp(account, now).then((code) => {
        if (counter === current) text.textContent = formatCode(code);
      });
    },
  };
}

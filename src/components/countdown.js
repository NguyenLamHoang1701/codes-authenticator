import { counterAt, secondsLeft } from '../core/totp.js';
import { svg } from './dom.js';

const RADIUS = 8;
const LENGTH = 2 * Math.PI * RADIUS;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Ring that empties over a code's lifetime. */
export function countdown(period, size = 20) {
  const circle = (name) => svg('circle', { class: name, cx: 10, cy: 10, r: RADIUS });
  const value = circle('ring-value');
  value.setAttribute('stroke-dasharray', LENGTH);
  const node = svg('svg', { class: 'ring', viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true' },
    circle('ring-track'), value);

  let counter = null;
  let expected = 0;
  let animation = null;
  return {
    node,
    update(now) {
      const left = secondsLeft(now, period);
      const next = counterAt(now, period);
      node.classList.toggle('urgent', left <= 5.05);
      const offset = LENGTH * (1 - left / period);
      if (calm.matches) {
        animation?.cancel();
        value.style.strokeDashoffset = offset;
        return;
      }
      // One animation per period; restarted too if the clock was changed or the computer slept.
      const drifted = Math.abs(performance.now() + left * 1000 - expected) > 700;
      if (next === counter && !drifted) return;
      counter = next;
      expected = performance.now() + left * 1000;
      animation?.cancel();
      animation = value.animate(
        [{ strokeDashoffset: offset }, { strokeDashoffset: LENGTH }],
        { duration: left * 1000, fill: 'forwards' },
      );
    },
  };
}

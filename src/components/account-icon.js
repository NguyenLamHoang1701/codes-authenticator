import { accountColor, accountGlyph } from '../core/account.js';
import { h } from './dom.js';

export function accountIcon(account, size = '') {
  const glyph = accountGlyph(account);
  return h('span', {
    class: `account-icon ${size} color-${accountColor(account)}${[...glyph].length > 1 ? ' wide' : ''}`,
    'aria-hidden': 'true',
  }, glyph);
}

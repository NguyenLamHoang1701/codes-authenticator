import { accountColor, cleanGlyph, COLORS, makeAccount, UserError } from '../core/account.js';
import { accountIcon } from '../components/account-icon.js';
import { h } from '../components/dom.js';
import { field, group, navBar, submitting } from '../components/form.js';
import * as vault from '../storage/vault.js';

export const codeFields = (account = {}) => ({
  algorithm: field({ label: 'Algorithm', value: account.algorithm ?? 'SHA1', options: ['SHA1', 'SHA256', 'SHA512'].map((a) => [a, a]) }),
  digits: field({ label: 'Digits', value: account.digits ?? 6, options: [['6', '6'], ['8', '8']] }),
  period: field({ label: 'Period (seconds)', type: 'number', value: account.period ?? 30, min: 5, max: 300, step: 1, required: true }),
});

export function editView(app, { id }) {
  const account = app.account(id);
  if (!account) {
    queueMicrotask(app.home);
    return { node: h('div') };
  }
  const draft = { ...account };
  const icon = h('div', { class: 'identity' });
  const drawIcon = () => icon.replaceChildren(accountIcon({ ...draft, issuer: draft.issuer || '?' }, 'large'));

  const fields = {
    issuer: field({ label: 'Service', value: account.issuer, maxlength: 100, required: true, oninput: (e) => { draft.issuer = e.target.value.trim(); drawIcon(); } }),
    account: field({ label: 'User Name', value: account.account, placeholder: 'Optional', maxlength: 200 }),
    glyph: field({ label: 'Letter or Emoji', value: account.glyph, placeholder: 'Automatic', maxlength: 20, oninput: (e) => { draft.glyph = cleanGlyph(e.target.value); drawIcon(); } }),
    ...codeFields(account),
  };
  const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Icon colour' }, COLORS.map((color) =>
    h('label', { class: `swatch color-${color}`, title: color },
      h('input', {
        type: 'radio', name: 'color', value: color, 'aria-label': color, checked: accountColor(account) === color,
        onchange: () => { draft.color = color; drawIcon(); },
      }))));
  drawIcon();

  const save = h('button', { type: 'submit', class: 'nav-action strong' }, 'Done');
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', { class: 'page', novalidate: true },
    navBar({ title: 'Edit', back: 'Cancel', onBack: app.back, action: save }),
    h('div', { class: 'page-content' },
      icon,
      error,
      group({}, fields.issuer.node, fields.account.node),
      group({ title: 'Icon' }, swatches, fields.glyph.node),
      group({ title: 'Code Settings', note: 'Change these only if the service tells you to. With wrong settings, codes are not accepted.' },
        fields.algorithm.node, fields.digits.node, fields.period.node)));

  submitting(form, save, error, async () => {
    if (!fields.issuer.input.value.trim()) throw new UserError('Enter a service name.', 'issuer');
    const next = makeAccount({
      ...account, color: draft.color, glyph: draft.glyph, issuer: fields.issuer.input.value, account: fields.account.input.value,
      algorithm: fields.algorithm.input.value, digits: fields.digits.input.value, period: fields.period.input.value,
    });
    const { issuer, account: user, glyph, color, algorithm, digits, period } = next;
    await vault.updateAccount(id, { issuer, account: user, glyph, color, algorithm, digits, period });
    await app.refresh();
    app.back();
  }, fields);
  return { node: form };
}

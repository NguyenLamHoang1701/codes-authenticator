import { h, uniqueId } from './dom.js';
import { icon } from './icons.js';

/** Labelled control for use inside group(). Pass `options` ([value, label] pairs) for a menu. */
export function field({ label, options, type = 'text', value, onchange, oninput, ...attributes }) {
  const id = uniqueId('field');
  const control = options
    ? h('select', { id, onchange }, options.map(([key, text]) => h('option', { value: key }, text)))
    : h('input', { id, type, autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', onchange, oninput, ...attributes });
  if (value !== undefined) control.value = value;
  return { node: h('div', { class: 'field' }, h('label', { for: id }, label), control), input: control };
}

/** Rounded card with an optional heading above and note below. */
export function group({ title, note } = {}, ...children) {
  return h('section', { class: 'group' },
    title && h('h2', { class: 'group-title' }, title),
    h('div', { class: 'card' }, children),
    note && h('p', { class: 'note' }, note));
}

export const infoRow = (label, value) =>
  h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), h('span', { class: 'field-value' }, value));

/** Tappable row of a group. */
export function actionRow({ label, detail, iconName, chevron, destructive, action }) {
  return h('button', { type: 'button', class: `action-row${destructive ? ' destructive' : ''}`, onclick: action },
    iconName && h('span', { class: 'action-icon' }, icon(iconName, 20)),
    h('span', { class: 'action-text' }, h('span', {}, label), detail && h('span', { class: 'action-detail' }, detail)),
    chevron && icon('next', 16));
}

/** Navigation bar: back on the left, title, one action on the right. */
export function navBar({ title, back, onBack, action }) {
  return h('header', { class: 'nav' },
    onBack ? h('button', { type: 'button', class: 'nav-back', onclick: onBack }, icon('back', 20), back ?? 'Back') : h('span'),
    title ? h('h1', {}, title) : h('span'),
    action ?? h('span'));
}

/** Runs a form's submit handler once at a time and shows its error. */
export function submitting(form, button, errorNode, task, fields = {}) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    errorNode.textContent = '';
    for (const { input } of Object.values(fields)) input.removeAttribute('aria-invalid');
    try {
      await task();
    } catch (error) {
      errorNode.textContent = error.name === 'UserError' || error.field ? error.message : 'Something went wrong. Please try again.';
      const input = fields[error.field]?.input;
      input?.setAttribute('aria-invalid', 'true');
      input?.focus();
    } finally {
      button.disabled = false;
    }
  });
}

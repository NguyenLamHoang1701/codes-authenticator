import { h, uniqueId } from './dom.js';

function show({ title, message, confirm, destructive, body, onConfirm }) {
  return new Promise((resolve) => {
    const id = uniqueId('dialog');
    const cancel = h('button', { type: 'button', class: 'button', onclick: () => dialog.close() }, 'Cancel');
    const ok = h('button', { type: 'submit', class: `button ${destructive ? 'danger' : 'primary'}` }, confirm);
    let result = false;
    const form = h('form', {
      onsubmit: async (event) => {
        event.preventDefault();
        if (ok.disabled) return;
        ok.disabled = true;
        const accepted = onConfirm ? await onConfirm() : true;
        ok.disabled = false;
        if (!accepted) return;
        result = accepted;
        dialog.close();
      },
    },
    h('h2', { id: `${id}-title` }, title),
    h('p', { id: `${id}-text` }, message),
    body,
    h('div', { class: 'dialog-buttons' }, cancel, ok));
    const dialog = h('dialog', { 'aria-labelledby': `${id}-title`, 'aria-describedby': `${id}-text` }, form);
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
    // Focus the safe choice when something would be destroyed.
    (form.querySelector('input') ?? (destructive ? cancel : ok)).focus();
  });
}

export const confirmDialog = (options) => show(options);

/** Dialog with one input. `check(value)` returns an error message, or nothing to accept. */
export function promptDialog({ label, type = 'text', check, ...options }) {
  const error = h('p', { class: 'error', role: 'alert' });
  const input = h('input', { type, class: 'boxed', 'aria-label': label, placeholder: label, autocomplete: 'off', spellcheck: 'false' });
  return show({
    ...options,
    body: h('div', {}, input, error),
    onConfirm: async () => {
      error.textContent = '';
      const problem = await check(input.value);
      if (!problem) return true;
      error.textContent = problem;
      input.select();
      return false;
    },
  });
}

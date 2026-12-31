import { h } from './dom.js';
import { icon } from './icons.js';

export function searchField({ onInput, onEnter }) {
  const input = h('input', {
    type: 'search', placeholder: 'Search', 'aria-label': 'Search codes', autocomplete: 'off', spellcheck: 'false',
    oninput: () => onInput(input.value),
    onkeydown: (event) => {
      if (event.key === 'Enter') onEnter();
      if (event.key === 'Escape' && input.value) { // First Escape clears, the next one closes.
        event.preventDefault();
        event.stopPropagation();
        input.value = '';
        onInput('');
      }
    },
  });
  return { node: h('label', { class: 'search' }, icon('search', 17), input), input };
}

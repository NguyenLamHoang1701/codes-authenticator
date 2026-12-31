// Runs before the first paint, so a dark popup never flashes white. Storage for extensions is
// asynchronous, hence this copy of the theme choice in localStorage.
document.documentElement.dataset.theme = localStorage.getItem('theme') ?? 'system';
document.documentElement.dataset.mode = { '?tab': 'tab', '?panel': 'panel' }[location.search] ?? 'popup';

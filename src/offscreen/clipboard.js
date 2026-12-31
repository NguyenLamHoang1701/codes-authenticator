// Overwrites the clipboard with a single space. navigator.clipboard needs a focused page, which a
// hidden one never is; the older command works, but refuses to copy an empty selection.
document.getElementById('blank').select();
document.execCommand('copy');

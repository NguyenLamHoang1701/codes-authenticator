// Thin wrapper around chrome.storage: `local` is on disk, `session` is in memory only.
const area = (name) => ({
  async get(key) {
    return (await chrome.storage[name].get(key))[key];
  },
  set: (key, value) => chrome.storage[name].set({ [key]: value }),
  remove: (keys) => chrome.storage[name].remove(keys),
});

export const disk = area('local');
export const memory = area('session');

/** Calls back with (area, changed keys) whenever any window of the extension writes. */
export function onStorageChange(callback) {
  const listener = (changes, areaName) => callback(areaName, changes);
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

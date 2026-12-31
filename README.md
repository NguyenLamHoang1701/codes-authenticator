# Codes: a 2FA authenticator for your browser

Verification codes in your toolbar, in the style of Apple Passwords. Everything is calculated and
stored on your computer. There is no server, no account and no telemetry.

## Supported browsers

| Browser | Status | Extensions page |
|---|---|---|
| Brave | Tested | `brave://extensions` |
| Microsoft Edge | Tested | `edge://extensions` |
| Google Chrome | Tested, with Chrome for Testing 159 | `chrome://extensions` |
| Opera | Tested, with Opera 142 | `opera://extensions` |
| Vivaldi | Tested, with Vivaldi 8.3; use Codes 1.1.1 or newer | `vivaldi://extensions` |
| Other Chromium browsers | May work, not tested; the side panel may be missing | `chrome://extensions` or similar |
| Firefox, Safari | Not supported: they lack some of the Chromium features used here | |

"Tested" means that the end-to-end tests passed on Windows, with the browser running hidden. Vivaldi was
tested in a visible window with adapted tests, which didn't cover its dialog for saving files.
It needs a browser based on Chromium 120 or newer.

## Install

1. Download this repository (**Code › Download ZIP**, then unzip it) or clone it.
2. Open your browser's extensions page (see the table above) and switch on **Developer mode**.
3. Choose **Load unpacked** and select the folder that contains `manifest.json`.
4. Pin **Codes** to the toolbar. `Alt+Shift+C` opens it too, unless another extension uses that shortcut.

There is nothing to build. Keep the folder where it is: the browser loads the extension from there, and
moving the folder gives it a new identity with an empty vault. Make a backup before you move it.

## Use

- **Add**: `+`, then scan a QR code (camera, picture file, or a pasted screenshot), type the setup key,
  or paste an `otpauth://` link. Camera and files open in a tab, because browsers can close popups when a
  permission or file dialog appears.
- **Copy**: click a code, or search and press Enter. Right-click a row for more.
- **Keep it open**: the browser closes a popup as soon as you click the page. The panel button at the top moves
  your codes to the side panel, which stays beside the page, also when you switch tabs, until you close it.
  It still locks after the time you chose.
- **Keyboard**: `/` or `Ctrl+F` searches, arrows move through the list, `Esc` goes back.
- **Codes refused by a service?** Your clock is probably off. See Settings › Clock.

## The passphrase, and what happens if you forget it

**It can't be recovered.** The passphrase is never stored, and nobody can reset it. If you forget it:

1. **Forgot Passphrase?** on the lock screen erases the vault, so you can start over.
2. Restore an encrypted backup, if you made one and know *its* passphrase.
3. Otherwise use each service's recovery codes and set up two-factor authentication again.

So make a backup (Settings › Backup, Import and Export), keep it somewhere other than this computer,
and keep the services' recovery codes. Changing the passphrase doesn't change existing backups.

## Security

| | |
|---|---|
| Codes | RFC 6238 with Web Crypto's HMAC; SHA-1, SHA-256, SHA-512; 6 or 8 digits |
| Encryption | AES-256-GCM with a new IV for each save; the header is authenticated |
| Key | PBKDF2-HMAC-SHA-256, 600,000 iterations, random 128-bit salt |
| Permissions | `storage`, `alarms` (auto-lock) and `sidePanel` (keeping codes open). No access to websites, tabs, cookies or history |
| On request | `clipboardWrite` and `offscreen`, only if you switch on clipboard clearing |
| Network | Blocked by the extension's own content security policy (`connect-src 'none'`), set in the manifest and again in the page, as Vivaldi doesn't fully apply the manifest's |
| Dependencies | [jsQR](https://github.com/cozmo/jsQR) 1.4.0 (Apache 2.0), unmodified in `src/vendor` |

### Limits you should know about

- **While unlocked, the key is in memory** (`chrome.storage.session`), as a popup forgets everything when
  it closes. It isn't written to disk by the extension and is removed on lock or when the browser closes.
  Malware running as you, or someone at your unlocked computer, could get at it. Lock when you leave.
- **On disk, the passphrase is the only protection.** Someone with a copy of your profile can guess
  offline as often as they like. Several unrelated words are much better than one with digits added.
- **Browser storage is not a backup.** Removing the extension, deleting the profile or a disk failure
  deletes your codes. Browser sync doesn't copy them.
- **Not encrypted**: preferences such as theme and lock time, and the approximate size of the vault.
- **Clipboard**: other programs can read a copied code. Clearing is optional and overwrites whatever is
  there by then, even something else you copied. It can't reach clipboard history (Windows+V) or
  synced devices, and doesn't happen if the browser closes first.
- **One device for both factors**: codes on the computer where you also store your passwords protect
  less than codes on a separate phone or security key.
- **Unencrypted exports** contain every key in readable form. Delete them right after use.

## Import and export

| Format | Import | Export |
|---|---|---|
| Codes backup (encrypted) | ✓ | ✓ |
| List of `otpauth://` links | ✓ | ✓ (after entering the passphrase) |
| Google Authenticator export QR codes | ✓ | |
| Aegis and 2FAS, unencrypted JSON | ✓ | |

Counter-based (HOTP) and Steam codes aren't supported. An import tells you how many it left out.

## Development

```
npm test                          unit tests, including all RFC 4226 and RFC 6238 vectors
npm run test:e2e                  loads the extension into separate, hidden browsers and uses it
node tests/e2e/run.js list        only that scenario; add --shots=folder for screenshots
npm run icons                     renders assets/icons/icon.svg to PNG
```

No packages to install; Node 22 or newer. The end-to-end tests use throwaway profiles and never touch
yours. They use Brave by default. To test another Chromium browser, or if Brave isn't in the
usual place, set `BRAVE_PATH` to the browser's executable. Vivaldi doesn't work with these tests as
they are, because it doesn't show pages while hidden.

| Folder | Contains |
|---|---|
| `src/core` | TOTP, base32, accounts, setup links, QR reading, imports, clipboard |
| `src/storage` | Encryption, the vault and its locking, preferences |
| `src/components` | List row, countdown, search, dialogs, menus, forms |
| `src/views` | One file per screen |
| `src/popup` | Page, styles, navigation |
| `src/background.js` | The two timers: auto-lock and clipboard clearing |

The screens are views of one page rather than separate HTML files, so moving between them is smooth
and the same code serves the popup and the tab.

## License

[MIT](LICENSE). The bundled jsQR library is under the [Apache License 2.0](src/vendor/jsQR.LICENSE.txt).

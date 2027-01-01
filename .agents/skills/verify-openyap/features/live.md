# Real paste, global hotkeys and media

These scripts run the built app against the real helper, a real TextEdit or Cursor window, and Music. Ask the user before every run: each one takes keyboard focus for up to a minute, and a key they press lands in the test document. The terminal needs Accessibility permission. Run `pnpm build` first. Each script prints what it saw and ends with `PASS`.

`live-history.mjs`, `live-hotkey.mjs` and `live-media.mjs` are out of date and cannot reach `PASS`: the first sends an old `listHistory` query, and the others look for controls that Settings no longer has. Update a script before you ask to run it.

| Script | Proves |
| --- | --- |
| `node scripts/live-paste.mjs textedit` | Two dictations paste in spoken order and the clipboard comes back. With `cursor`, also the app and project of each session. |
| `node scripts/live-paste-last.mjs` | Control+Option+V pastes the last text while the modifiers stay held. |
| `node scripts/live-history.mjs` | The History row holds Cursor's bundle ID and the workspace folder. |
| `node scripts/live-hotkey.mjs` | Toggle, hold, a hold too short to count, the shortcut recorder, and the notice with no model. |
| `node scripts/live-helper-hotkeys.mjs` | The helper's matching rules alone, and that no key stays swallowed after its parent dies. |
| `node scripts/live-media.mjs` | Music pauses while recording and resumes, also when the app quits. |

- Presses are synthetic HID events. They pass through the same event tap, but a physical key press is not proven.
- `live-media.mjs` plays a library track named `spike`. Set `OPENYAP_MEDIA_TRACK` to one the user has.
- A failed run can leave the temporary TextEdit document open. Close it without saving.

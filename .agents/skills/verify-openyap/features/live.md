# Real paste, global hotkeys and media

A dictation ends with text pasted into the app the user is working in, started by a shortcut pressed anywhere on the Mac, with their music paused while they speak. The isolated instance replaces all three, so these checks run the built app against the real helper, a real TextEdit or Cursor window, and Music.

## Sub-features

- `live-paste` pastes two dictations into the focused document in spoken order, even when the provider answers the second one first, and puts the user's clipboard back.
- `live-paste-last` replays the latest text into a newly focused TextEdit document while Control and Option remain held, preserves the clipboard, and leaves sessions unchanged.
- `live-target` records the app that received the paste, and the Cursor workspace folder as its project, in the session and in its History row.
- `live-hotkey-toggle` starts and stops a recording with Option+D from another app, and leaves no `∂` in the document.
- `live-hotkey-hold` records while Right Option is held. A hold of 100 ms is cancelled: no audio is sent and nothing is pasted.
- `live-hotkey-recorder` sends Option+D to the Settings window while the shortcut recorder listens, and starts no recording until the recorder stops.
- `live-hotkey-setup` shows the setup notice and records nothing when no transcription model is saved.
- `live-helper-matching` holds the tap's matching rules against a real TextEdit: key repeats, Option released before D, a lone modifier as the shortcut, a modifier added in the middle of a hold, and no swallowed key after the parent process dies.
- `live-media` pauses Music while a recording runs and resumes it afterwards. It sends nothing when nothing plays or when the user paused it themselves, and it resumes Music when the app quits during a recording.

## How to get to it (user POV)

- Put the cursor in a document in another app, press Option+D, speak, and press Option+D again. The text appears where the cursor is.
- Hold Right Option, speak, and release.
- Play a song in Music, then dictate.
- Dictate into a Cursor window, then open History and read the row's app and project.

## Driving it with control-openyap

Preconditions: `pnpm build` has run. The terminal that runs the script has Accessibility permission in System Settings. The user has agreed to the run: each script opens a window, takes keyboard focus, and types and pastes into it for up to a minute. `control-openyap` does not drive these. Each bullet is one script, run from the repo root, that prints what it saw and ends with `PASS`.

- **Paste in spoken order.** `node scripts/live-paste.mjs textedit`. It prints `Provider completion order: 2, 1`, the document text with `First spoken sentence.` before `Second spoken sentence.`, and `Clipboard restored: true`.
- **Paste last with held modifiers.** `node scripts/live-paste-last.mjs`. It checks the no-history pill error, dictates into one document, and presses Control+Option+V into a second document. It asserts exact text before releasing the modifiers, clipboard restoration, and unchanged sessions. The output names its evidence folder.
- **Paste into Cursor.** `node scripts/live-paste.mjs cursor`. Same proof, and each delivered session names Cursor's bundle ID and the temporary folder as its project.
- **History row of a paste.** `node scripts/live-history.mjs`. The newest History entry holds Cursor's bundle ID and the workspace folder name.
- **Shortcuts through the app.** `node scripts/live-hotkey.mjs`. It prints lines (a) to (e): toggle, hold, the recorder taking Option+D, and the cancelled short hold, then `PASS (c)` for the setup notice with no model.
- **Shortcuts through the helper alone.** `node scripts/live-helper-hotkeys.mjs`. It prints one line per matching rule, each with `TextEdit text ""` or `nothing typed`, then the exit time of the helper after its parent is killed.
- **Media.** `node scripts/live-media.mjs`. It prints lines (1) to (5) with Music's state and position read through AppleScript, then restores the state and position Music had before.
- **Proof.** Keep the script's full output. It names what was real and what was replaced. Copy it under `docs/evidence/` only when the plan asks for committed evidence.

## Gotchas

- Ask the user before every run. The scripts take over the keyboard and put windows in front of them, and a key they press during the run lands in the test document.
- Shortcut presses are synthetic HID events posted by a small Swift tool the script compiles first. They pass through the same event tap as a real key. A physical key press is still not proven.
- `live-media.mjs` plays a library track named `spike`. Set `OPENYAP_MEDIA_TRACK` to a track the user's library has. It fails at once when Music has no such track.
- `live-paste.mjs cursor` and `live-history.mjs` need Cursor installed. They open a temporary folder in it and close it afterwards.
- A failed run can leave the temporary TextEdit document open. Close it without saving.

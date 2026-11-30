# Hotkeys

Hotkeys lets a user rebind, clear, and review the Toggle shortcut (press to start, press to stop) and the Hold shortcut (record while held) from the Settings window.

## Sub-features

- `hotkeys-defaults` shows `Option + D` for Toggle and `Right Option` for Hold on first launch.
- `hotkeys-record` captures a chord or a lone modifier and saves it.
- `hotkeys-reject` refuses a key without a modifier and a shortcut the other action already uses.
- `hotkeys-escape` cancels recording with Escape or the row's `Cancel` button and keeps the old shortcut.
- `hotkeys-clear` removes a shortcut and shows `Not set`.
- `hotkeys-persist` keeps the shortcuts across a reload and in `settings.json`.

## How to get to it (user POV)

- Choose Settings in the sidebar and find the `Hotkeys` card below the `Projects` card.
- Click `Record` in the `Toggle` or `Hold` row, then press the shortcut.

## Driving it with control-openyap

Preconditions:

- `$C launch` and `$C doctor` reports `ok: true`.
- No shortcut has been changed in this instance.

- **Defaults.** Run `$C text --group Toggle --testid toggle-shortcut` and `$C text --group Hold --testid hold-shortcut`. They return `Option + D` and `Right Option`.
- **Reject a bare key.** Run `$C click --group Toggle --role button --name Record`, `$C wait --group Toggle --testid toggle-shortcut --text-is "Press keys…"`, and `$C press --key KeyL`. `$C wait --group Toggle --role alert --has-text modifier` passes. While the row records, its button reads `Cancel`.
- **Escape.** Run `$C press --key Escape`. `$C wait --group Toggle --testid toggle-shortcut --text-is "Option + D"` passes.
- **Record a chord.** Run `$C click --group Toggle --role button --name Record`, wait for `Press keys…`, then `$C press --key "Alt+Shift+KeyL"`. `$C wait --group Toggle --testid toggle-shortcut --text-is "Option + Shift + L"` passes.
- **Reject a conflict.** Run `$C click --group Hold --role button --name Record`, wait for `Press keys…` on `hold-shortcut`, then `$C press --key "Alt+Shift+KeyL"`. `$C wait --group Hold --role alert --text-is "Toggle and Hold cannot use the same shortcut."` passes. Capture `$C screenshot --path hotkeys/conflict.png --full-page`. Press `$C press --key Escape`; Hold still reads `Right Option`.
- **Record a lone modifier.** Run `$C click --group Hold --role button --name Record`, wait for `Press keys…`, then `$C keydown --key ControlRight` and `$C keyup --key ControlRight`. `$C wait --group Hold --testid hold-shortcut --text-is "Right Control"` passes.
- **Cancel.** Run `$C click --group Hold --role button --name Record`, wait for `Press keys…`, then `$C click --group Hold --role button --name Cancel`. Hold still reads `Right Control`.
- **Confirm persistence.** Run `$C reload`, then the two `text` commands again. They return `Option + Shift + L` and `Right Control`. `$C settings` shows `hotkeys.toggle` as `{ kind: "chord", keyCode: 37, modifiers: ["option", "shift"] }` and `hotkeys.hold` as `{ kind: "modifier", keyCode: 62 }`.
- **Clear.** Run `$C click --group Hold --role button --name Clear`. `$C wait --group Hold --testid hold-shortcut --text-is "Not set"` passes and the row has no `Clear` button.
- **Proof.** Run `$C screenshot --path hotkeys/final.png --full-page` and `$C snapshot --card Hotkeys --path hotkeys/final.aria.txt`.

## Gotchas

- Proven through `control-openyap` on commit `eecb84a`: every bullet above.
- This recipe proves the recorder and what it saves. It does not prove that pressing the shortcut starts a recording: the clipboard-only platform registers no global hotkeys. That needs `node scripts/live-hotkey.mjs`, which takes keyboard focus and needs Accessibility permission.
- Wait for `Press keys…` before pressing. A key sent before the recorder listens is typed into the page and ignored.
- While one row is recording, the other row's `Record` button is disabled. Finish or press Escape first.
- Escape and `Cancel` do not remove an alert. It stays until the next `Record` click or a saved shortcut, so `$C count --group Toggle --role alert` is still `1` after the Escape step.
- Key names are Playwright codes: `KeyL`, `Alt`, `Shift`, `ControlRight`. Shortcut labels depend on the keyboard layout, so `L` can differ on a non-US layout.
- Recording stops when the Settings window loses focus. Do not drive the pill between `Record` and the key press.

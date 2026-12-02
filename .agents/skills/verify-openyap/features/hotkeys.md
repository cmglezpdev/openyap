# Hotkeys

Hotkeys lets a user rebind, clear, reset, and review the Toggle shortcut (press to start, press to stop) and the Hold shortcut (record while held) from the Settings page.

## Sub-features

- `hotkeys-defaults` shows `Option + D` for Toggle and `Right Option` for Hold on first launch.
- `hotkeys-record` captures a chord or a lone modifier and saves it.
- `hotkeys-reject` refuses a key without a modifier and a shortcut the other action already uses.
- `hotkeys-escape` cancels recording with Escape or the row's `Cancel recording` button and keeps the old shortcut.
- `hotkeys-clear` removes a shortcut and shows `Not set`. `Reset to defaults` appears once a shortcut differs from the default and restores both.
- `hotkeys-persist` keeps the shortcuts across a reload and in `settings.json`.

## How to get to it (user POV)

- Choose Settings in the sidebar and find the `Hotkeys` section below `Appearance`.
- Click the shortcut button of the `Toggle` or `Hold` row, then press the shortcut.

## Driving it with control-openyap

Preconditions:

- `$C launch` and `$C doctor` reports `ok: true`.
- No shortcut has been changed in this instance.

- **Defaults.** Run `$C attr --group Toggle --testid toggle-shortcut --attr aria-label` and `$C attr --group Hold --testid hold-shortcut --attr aria-label`. They return `Toggle: Option + D. Change` and `Hold: Right Option. Change`.
- **Reject a bare key.** Run `$C click --group Toggle --testid toggle-shortcut`, `$C wait --group Toggle --testid toggle-shortcut --text-is "Press keys"`, and `$C press --key KeyL`. `$C wait --group Toggle --role alert --has-text modifier` passes. While the row records, its clear button reads `Cancel recording`.
- **Escape.** Run `$C press --key Escape`. `$C wait --group Toggle --testid toggle-shortcut --attr-is "aria-label=Toggle: Option + D. Change"` passes.
- **Record a chord.** Run `$C click --group Toggle --testid toggle-shortcut`, wait for `Press keys`, then `$C press --key "Alt+Shift+KeyL"`. `$C wait --group Toggle --testid toggle-shortcut --attr-is "aria-label=Toggle: Option + Shift + L. Change"` passes.
- **Reject a conflict.** Run `$C click --group Hold --testid hold-shortcut`, wait for `Press keys` on `hold-shortcut`, then `$C press --key "Alt+Shift+KeyL"`. `$C wait --group Hold --role alert --text-is "Toggle and Hold cannot use the same shortcut."` passes, and the row offers the button `Use Option + Shift + L for Hold`. Capture `$C screenshot --path hotkeys/conflict.png --full-page`. Press `$C press --key Escape`; Hold still reads `Hold: Right Option. Change`.
- **Record a lone modifier.** Run `$C click --group Hold --testid hold-shortcut`, wait for `Press keys`, then `$C keydown --key ControlRight` and `$C keyup --key ControlRight`. `$C wait --group Hold --testid hold-shortcut --attr-is "aria-label=Hold: Right Control. Change"` passes.
- **Cancel.** Run `$C click --group Hold --testid hold-shortcut`, wait for `Press keys`, then `$C click --group Hold --role button --name "Cancel recording"`. Hold still reads `Right Control`.
- **Confirm persistence.** Run `$C reload`, then the two `attr` commands again. They return `Option + Shift + L` and `Right Control`. `$C settings` shows `hotkeys.toggle` as `{ kind: "chord", keyCode: 37, modifiers: ["option", "shift"] }` and `hotkeys.hold` as `{ kind: "modifier", keyCode: 62 }`.
- **Clear.** Run `$C click --group Hold --role button --name "Clear Hold"`. `$C wait --group Hold --testid hold-shortcut --attr-is "aria-label=Hold: Not set. Change"` passes and `$C count --group Hold --role button --name "Clear Hold"` returns `0`.
- **Reset.** Run `$C click --role button --name "Reset to defaults"`. Both rows read `Option + D` and `Right Option` again, and `$C wait --role button --name "Reset to defaults" --count 0` passes.
- **Proof.** Run `$C screenshot --path hotkeys/final.png --full-page` and `$C snapshot --section Hotkeys --path hotkeys/final.aria.txt`.

## Gotchas

- Proven through `control-openyap` on commit `2677182`: every bullet above.
- This recipe proves the recorder and what it saves. It does not prove that pressing the shortcut starts a recording: the clipboard-only platform registers no global hotkeys. That needs `node scripts/live-hotkey.mjs`, which takes keyboard focus and needs Accessibility permission.
- Wait for `Press keys…` before pressing. A key sent before the recorder listens is typed into the page and ignored.
- While one row is recording, the other row's shortcut button is disabled. Finish or press Escape first.
- Escape and `Cancel recording` do not remove an alert. It stays until the next recording click or a saved shortcut, so `$C count --group Toggle --role alert` is still `1` after the Escape step.
- Key names are Playwright codes: `KeyL`, `Alt`, `Shift`, `ControlRight`. Shortcut labels depend on the keyboard layout, so `L` can differ on a non-US layout.
- Recording stops when the main window loses focus. Do not drive the pill between the shortcut click and the key press.
- The shortcut button's text is key caps, so read its value from `aria-label`. `$C text` returns the caps and the symbol of a modifier.
- The notice `Hotkeys and pasting need Accessibility permission.` with `Allow Accessibility` shows above the rows only when permission is denied. See [onboarding.md](./onboarding.md).

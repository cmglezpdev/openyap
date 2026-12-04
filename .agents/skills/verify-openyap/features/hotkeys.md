# Hotkeys

Hotkeys lets a user rebind, clear, reset, and review Toggle (press to start, press to stop), Hold (record while held), and Cancel (discard a recording without pasting) from the Settings page.

## Sub-features

- `hotkeys-defaults` shows `Option + D` for Toggle, `Right Option` for Hold, and `Escape` for Cancel on first launch.
- `hotkeys-record` captures a chord or a lone modifier for Toggle and Hold and saves it.
- `hotkeys-reject` refuses a key without a modifier for Toggle and Hold and a shortcut another action already uses.
- `hotkeys-escape` cancels Toggle or Hold shortcut recording with Escape or the row's `Cancel recording` button and keeps the old shortcut.
- `hotkeys-cancel` accepts Escape, a bare key, or a chord for Cancel, rejects a lone modifier and conflicts with Toggle or Hold, and persists the choice.
- `hotkeys-outside` stops shortcut recording on an outside click so later typing does not become the shortcut.
- `hotkeys-clear` removes a shortcut and shows `Not set`. `Reset to defaults` appears once a shortcut differs from the default and restores all three.
- `hotkeys-persist` keeps the shortcuts across a reload and in `settings.json`.

## How to get to it (user POV)

- Choose Settings in the sidebar and find the `Hotkeys` section below `Appearance`.
- Click the shortcut button of the `Toggle`, `Hold`, or `Cancel` row, then press the shortcut.

## Driving it with control-openyap

Preconditions:

- `$C launch --instance updates` and `$C doctor --instance updates` reports `ok: true`. Run `$C configure-models --instance updates`, then `$C click --role link --name Settings --instance updates` to open the configured workspace's Settings page. Append `--instance updates` to every command below.
- No shortcut has been changed in this instance.

- **Defaults.** Run `$C attr --group Toggle --testid toggle-shortcut --attr aria-label`, `$C attr --group Hold --testid hold-shortcut --attr aria-label`, and `$C attr --group Cancel --testid cancel-shortcut --attr aria-label`. They return `Toggle: Option + D. Change`, `Hold: Right Option. Change`, and `Cancel: Escape. Change`.
- **Reject a bare key.** Run `$C click --group Toggle --testid toggle-shortcut`, `$C wait --group Toggle --testid toggle-shortcut --text-is "Press keys"`, and `$C press --key KeyL`. `$C wait --group Toggle --role alert --has-text modifier` passes. While the row records, its clear button reads `Cancel recording`.
- **Escape.** Run `$C press --key Escape`. `$C wait --group Toggle --testid toggle-shortcut --attr-is "aria-label=Toggle: Option + D. Change"` passes.
- **Record a chord.** Run `$C click --group Toggle --testid toggle-shortcut`, wait for `Press keys`, then `$C press --key "Alt+Shift+KeyL"`. `$C wait --group Toggle --testid toggle-shortcut --attr-is "aria-label=Toggle: Option + Shift + L. Change"` passes.
- **Reject a conflict.** Run `$C click --group Hold --testid hold-shortcut`, wait for `Press keys` on `hold-shortcut`, then `$C press --key "Alt+Shift+KeyL"`. `$C wait --group Hold --role alert --text-is "Toggle and Hold cannot use the same shortcut."` passes, and the row offers the button `Use Option + Shift + L for Hold`. Capture `$C screenshot --path hotkeys/conflict.png --full-page`. Press `$C press --key Escape`; Hold still reads `Hold: Right Option. Change`.
- **Record a lone modifier.** Run `$C click --group Hold --testid hold-shortcut`, wait for `Press keys`, then `$C keydown --key ControlRight` and `$C keyup --key ControlRight`. `$C wait --group Hold --testid hold-shortcut --attr-is "aria-label=Hold: Right Control. Change"` passes.
- **Cancel.** Run `$C click --group Hold --testid hold-shortcut`, wait for `Press keys`, then `$C click --group Hold --role button --name "Cancel recording"`. Hold still reads `Right Control`.
- **Confirm persistence.** Run `$C reload`, then the two `attr` commands again. They return `Option + Shift + L` and `Right Control`. `$C settings` shows `hotkeys.toggle` as `{ kind: "chord", keyCode: 37, modifiers: ["option", "shift"] }` and `hotkeys.hold` as `{ kind: "modifier", keyCode: 62 }`.
- **Clear.** Run `$C click --group Hold --role button --name "Clear Hold"`. `$C wait --group Hold --testid hold-shortcut --attr-is "aria-label=Hold: Not set. Change"` passes and `$C count --group Hold --role button --name "Clear Hold"` returns `0`.
- **Reset.** Run `$C click --role button --name "Reset to defaults"`. The three `attr` commands from Defaults return `Option + D`, `Right Option`, and `Escape` again, and `$C wait --role button --name "Reset to defaults" --count 0` passes.
- **Outside click.** With Toggle at its default, run `$C click --group Toggle --testid toggle-shortcut`, `$C wait --group Toggle --testid toggle-shortcut --text-is "Press keys"`, then `$C click --role switch --name "Pause media while recording"` and `$C press --key Shift+KeyA`. `$C wait --group Toggle --testid toggle-shortcut --attr-is "aria-label=Toggle: Option + D. Change"` passes. `$C settings` still shows Toggle as `{ kind: "chord", keyCode: 2, modifiers: ["option"] }`. Capture `$C snapshot --section Hotkeys --path hotkeys/outside.aria.txt` and `$C screenshot --path hotkeys/outside.png --full-page`.
- **Cancel accepts keys.** Run `$C click --group Cancel --testid cancel-shortcut`, `$C wait --group Cancel --testid cancel-shortcut --text-is "Press keys"`, then `$C press --key KeyL`. `$C wait --group Cancel --testid cancel-shortcut --attr-is "aria-label=Cancel: L. Change"` passes. Click and wait on Cancel again, then `$C press --key Alt+Shift+KeyK`; `$C wait --group Cancel --testid cancel-shortcut --attr-is "aria-label=Cancel: Option + Shift + K. Change"` passes.
- **Cancel rejects a modifier.** Click Cancel and wait for Press keys again, then `$C keydown --key ControlRight` and `$C keyup --key ControlRight`. `$C wait --group Cancel --role alert --text-is "Use a key with optional modifiers, not a modifier alone."` passes. `$C wait --group Toggle --testid toggle-shortcut --disabled` and `$C wait --group Hold --testid hold-shortcut --disabled` pass while Cancel is recording. Capture `$C snapshot --group Cancel --path hotkeys/cancel-modifier.aria.txt` and `$C screenshot --path hotkeys/cancel-modifier.png --full-page`. `$C click --group Cancel --role button --name "Cancel recording"` exits; `$C wait --group Cancel --testid cancel-shortcut --attr-is "aria-label=Cancel: Option + Shift + K. Change"` passes.
- **Cancel rejects Toggle.** Click Cancel and wait for Press keys, then `$C press --key Alt+KeyD`. `$C wait --group Cancel --role alert --text-is "Toggle and Cancel cannot use the same shortcut."` passes. `$C snapshot --group Cancel --path hotkeys/cancel-toggle-conflict.aria.txt` still shows `Cancel: Option + Shift + K. Change` and the recorder has stopped.
- **Cancel rejects Hold.** `$C click --group Hold --testid hold-shortcut`, `$C wait --group Hold --testid hold-shortcut --text-is "Press keys"`, and `$C press --key Alt+Shift+KeyJ` set Hold to `Option + Shift + J`. `$C wait --group Hold --testid hold-shortcut --attr-is "aria-label=Hold: Option + Shift + J. Change"` passes. Click Cancel and wait for Press keys, then `$C press --key Alt+Shift+KeyJ`. `$C wait --group Cancel --role alert --text-is "Hold and Cancel cannot use the same shortcut."` passes. Capture `$C snapshot --group Cancel --path hotkeys/cancel-hold-conflict.aria.txt` and `$C screenshot --path hotkeys/cancel-conflict.png --full-page`; Cancel still has Option + Shift + K.
- **Cancel accepts Escape.** Click Cancel and wait for Press keys, then `$C press --key Escape`. `$C wait --group Cancel --testid cancel-shortcut --attr-is "aria-label=Cancel: Escape. Change"` passes. Escape saves a key in this row, so use its Cancel recording button when abandoning a recording.
- **Cancel persists.** Click Cancel and wait for Press keys, then `$C press --key Alt+Shift+KeyK`. `$C wait --group Cancel --testid cancel-shortcut --attr-is "aria-label=Cancel: Option + Shift + K. Change"` passes. `$C reload`, then `$C attr --group Cancel --testid cancel-shortcut --attr aria-label` returns the same chord. `$C settings` shows `hotkeys.cancel` as `{ kind: "chord", keyCode: 40, modifiers: ["option", "shift"] }`. Capture `$C snapshot --section Hotkeys --path hotkeys/cancel-persist.aria.txt` and `$C screenshot --path hotkeys/cancel-persist.png --full-page`.
- **Clear Cancel and reset.** Run `$C click --group Cancel --role button --name "Clear Cancel"`. `$C wait --group Cancel --testid cancel-shortcut --attr-is "aria-label=Cancel: Not set. Change"` passes, `$C count --group Cancel --role button --name "Clear Cancel"` returns `0`, and `$C settings` shows `hotkeys.cancel: null`. `$C click --role button --name "Reset to defaults"` restores all three defaults; the three `attr` commands from Defaults return Option + D, Right Option, and Escape.
- **Proof.** Run `$C screenshot --path hotkeys/final.png --full-page` and `$C snapshot --section Hotkeys --path hotkeys/final.aria.txt`.

## Gotchas

- Cancel accepts keys through Clear Cancel and reset, the outside click, and the three defaults were proven on `9dd0d7f`, run `updates-20261204-031242`. The earlier Toggle and Hold recipe was proven on `2677182`; it was not re-run in full in the Cancel run.
- This recipe proves the recorder and what it saves. It does not prove that pressing the shortcut starts a recording: the clipboard-only platform registers no global hotkeys. That needs `node scripts/live-hotkey.mjs`, which takes keyboard focus and needs Accessibility permission.
- Wait for `Press keys…` before pressing. A key sent before the recorder listens is typed into the page and ignored.
- While one row is recording, the other rows' shortcut buttons are disabled. Finish or click Cancel recording first. Escape abandons Toggle or Hold recording, but saves Escape for Cancel.
- A conflict stops the Cancel recorder and keeps its old shortcut. A rejected lone modifier leaves it recording. Do not try to click Cancel recording after a conflict; that button has already become Clear Cancel.
- Escape and `Cancel recording` do not remove an alert. It stays until the next recording click or a saved shortcut, so `$C count --group Toggle --role alert` is still `1` after the Escape step.
- Key names are Playwright codes: `KeyL`, `Alt`, `Shift`, `ControlRight`. Shortcut labels depend on the keyboard layout, so `L` can differ on a non-US layout.
- Recording stops when the main window loses focus. Do not drive the pill between the shortcut click and the key press.
- The shortcut button's text is key caps, so read its value from `aria-label`. `$C text` returns the caps and the symbol of a modifier.
- The notice `Hotkeys and pasting need Accessibility permission.` with `Allow Accessibility` shows above the rows only when permission is denied. See [onboarding.md](./onboarding.md).

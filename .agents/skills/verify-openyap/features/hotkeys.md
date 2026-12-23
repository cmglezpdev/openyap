# Hotkeys

- Each row is a `--group` with a shortcut button, such as `$C click --group Toggle --testid toggle-shortcut`. The others are `hold`, `cancel`, `pasteLast`, `openHistory`, `openAnalytics`, `openDictionary` and `openSettings`, each with `-shortcut`.
- Wait for `--text-is "Press keys"` before you press. A key sent earlier goes to the page.
- The button shows key caps. Read its value from `aria-label`, such as `Toggle: Option + D. Change`.
- `$C press --key "Alt+Shift+KeyL"` records a chord. A lone modifier needs `$C keydown --key ControlRight` and `$C keyup --key ControlRight`. Labels depend on the keyboard layout.
- Escape abandons a recording, but in the Cancel row it is saved as the key. Use that row's `Cancel recording` button.
- A conflict stops the recorder and keeps the old shortcut. A rejected key leaves it recording. The alert stays until the next recording or a saved shortcut.
- While one row records, the others are disabled. Recording stops when the main window loses focus, so do not touch the pill in between.
- `$C tray` shows the accelerators of the page shortcuts, with `registerAccelerator: false`.

This instance registers no global hotkeys, so it never proves that a press starts a recording. See [live.md](./live.md).

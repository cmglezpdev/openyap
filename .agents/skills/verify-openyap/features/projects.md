# Projects

- A rule is `--group "Project rule 1"`. It saves as soon as it is valid, and an invalid draft never reaches `$C settings`.
- The app picker opens in a popup outside the section, so do not scope its options with `--section`. Type any bundle ID and choose `Use <id>`. After one dictation it also offers `Clipboard test` (`test.clipboard`), the only target of this instance.
- `Delete rule` and `Done` are disabled while a save is pending.
- The grip shows only when two rules share an app: order matters inside one app. No test covers its keyboard and drag reorder.

Not proven here: matching the window title of a real app.

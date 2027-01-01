# Tray

- The processing line lasts only as long as the provider takes. Launch with `--provider-delay 1500` to read it.
- `toggle` while recording confirms the recording and delivers it. It does not cancel.
- Before `configure-models`, `$C tray --id toggle` opens Speech to text and starts no session.
- To prove that a page opens in a new window, run `$C close-window` first. Wait for the page's heading before `$C windows`, which reports `visible: false` until the page is ready. `$C activate` is the Dock icon.
- `--id quit` ends the app. Read `$C sessions` and `$C requests` first. Run `$C stop` afterwards: its `final-state.json` has neither.

# Tray

The tray toggles recording, shows recording or processing status, opens pages, and quits OpenYap. Closing the main window keeps the app running.

## Sub-features

- `tray-toggle` uses Start Dictation or Stop Dictation from the same state as the pill. Stop Dictation confirms the recording; it does not cancel it.
- `tray-status` shows a disabled line under the toggle: `Recording…` while recording, otherwise the processing step, such as `Transcribing…`. There is no status line when idle. The tray keeps its literal ellipsis; the pill uses three bouncing dots beside the same words.
- `tray-pages` opens Analytics, History, Dictionary, Settings, or About. Start Dictation with no Transcription model opens Speech to text instead.
- `tray-close` opens a new main window after a close while the pill stays available.
- `tray-groups` separates the menu into three groups: dictation (toggle and status), pages (Analytics, History, Dictionary, Settings…), and the app (About OpenYap, Quit OpenYap).

## How to get to it (user POV)

- Click the OpenYap icon in the macOS menu bar. The menu lists Start Dictation or Stop Dictation, a separator, Analytics, History, Dictionary, Settings…, a separator, About OpenYap, and Quit OpenYap.
- Close the main window and reopen it through the tray or Dock icon.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, `$C doctor`, and `$C configure-models`.

- **Prime capture.** Start recording from the pill, then `$C tray`. It lists `toggle` as Stop Dictation, a disabled `status` item Recording…, a `separator`, then `analytics`, `history`, `dictionary`, `settings`, a `separator`, `about`, and `quit`. Each item reports its `type`, `normal` or `separator`.
- **Cancel.** Run `$C click --window pill --role button --name "Cancel recording"` and `$C tray`. Toggle becomes Start Dictation and the status item is gone.
- **Navigate.** Run `$C tray --id analytics` and `$C wait --role heading --name Analytics`, `$C tray --id history` and `$C wait --role heading --name History`, `$C tray --id dictionary` and `$C wait --role heading --name Dictionary`. Then `$C tray --id settings` and `$C wait --role heading --name Settings`.
- **Reopen.** Run `$C close-window`, `$C windows`, `$C tray --id settings`, and `$C windows`. The first `windows` lists no `OpenYap` window, the second lists it with `visible: true`, and `$C attr --role link --name Settings --attr aria-current` returns `page`: the new window opens on the requested page.
- **No model.** On a fresh launch, before `$C configure-models`, run `$C tray --id toggle`. The main window opens on `Speech to text` and `$C sessions` has no session.
- **Dock.** Run `$C close-window`, `$C activate`, and `$C windows`. The main window is visible again.
- **Toggle.** Run `$C tray --id toggle`, `$C wait --window pill --css '[data-state="recording"]' --count 1`, and `$C wait-audio`. Run `$C tray --id toggle` again to stop, then `$C sessions --wait-state delivered`. The session ends `delivered`, not `cancelled`.
- **Proof.** Capture `$C screenshot --path tray/settings.png` and `$C snapshot --path tray/settings.aria.txt`; retain the tray and windows command results in actions.jsonl.

## Gotchas

- Quit OpenYap is not driven. About OpenYap is covered in [About](./about.md).
- The processing status lasts only as long as the provider takes. Launch with `--provider-delay 1500` to read it with `$C tray`.
- Stopping through the tray delivers to the clipboard like any dictation. Do not run it while another delivery is in progress.
- Quit OpenYap runs normal shutdown and ends the driver app. Use `$C stop` afterward to retain artifacts and clean up.

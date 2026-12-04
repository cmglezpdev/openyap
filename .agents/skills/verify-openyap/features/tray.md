# Tray

The tray toggles recording, shows recording or processing status, opens pages, and quits OpenYap. Closing the main window keeps the app running.

## Sub-features

- `tray-toggle` uses Start Dictation or Stop Dictation from the same state as the pill. Stop Dictation confirms the recording; it does not cancel it.
- `tray-status` shows a disabled line under the toggle: `Recording…` while recording, otherwise the processing step, such as `Transcribing…`. There is no status line when idle. The tray keeps its literal ellipsis; the pill uses three bouncing dots beside the same words.
- `tray-pages` opens Analytics, History, Settings, or the last main-window page. Start Dictation with no Transcription model opens Speech to text instead.
- `tray-close` reopens a hidden window while the pill stays available.
- `tray-groups` separates the menu into three groups: dictation (toggle and status), pages (Analytics, History, Settings…), and the app (Open or Hide OpenYap, Quit OpenYap).

## How to get to it (user POV)

- Click the OpenYap icon in the macOS menu bar. The menu lists Start Dictation or Stop Dictation, a separator, Analytics, History, Settings…, a separator, Open OpenYap, and Quit OpenYap.
- Close the main window and reopen it through the tray or Dock icon.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, `$C doctor`, and `$C configure-models`.

- **Prime capture.** Start recording from the pill, then `$C tray`. It lists `toggle` as Stop Dictation, a disabled `status` item Recording…, a `separator`, then `analytics`, `history`, `settings`, a `separator`, `open`, and `quit`. Each item reports its `type`, `normal` or `separator`. The driver captures menu rebuilds at Electron's boundary.
- **Cancel.** Run `$C click --window pill --role button --name "Cancel recording"` and `$C tray`. Toggle becomes Start Dictation and the status item is gone.
- **Navigate.** Run `$C tray --id analytics` and `$C wait --role heading --name Analytics`, `$C tray --id history` and `$C wait --role heading --name History`. Then `$C tray --id settings` and `$C wait --role heading --name Settings`.
- **Reopen.** Run `$C close-window`, `$C windows`, `$C tray --id open`, and `$C windows`. The main window goes from `visible: false` to `visible: true`, and `$C attr --role link --name Settings --attr aria-current` returns `page`: the page is the same.
- **No model.** On a fresh launch, before `$C configure-models`, run `$C tray --id toggle`. The main window opens on `Speech to text` and `$C sessions` has no session.
- **Dock.** Run `$C close-window`, `$C activate`, and `$C windows`. The main window is visible again.
- **Toggle.** Run `$C tray --id toggle`, `$C wait --window pill --css '[data-state="recording"]' --count 1`, and `$C wait-audio`. Run `$C tray --id toggle` again to stop, then `$C sessions --wait-state delivered`. The session ends `delivered`, not `cancelled`.
- **Proof.** Capture `$C screenshot --path tray/settings.png` and `$C snapshot --path tray/settings.aria.txt`; retain the tray and windows command results in actions.jsonl.

## Gotchas

- Proven through `control-openyap` on commit `2677182`: every bullet above, and a `Transcribing…` status item during processing. Quit OpenYap has not been run through this driver.
- Background runs use an empty tray image. They draw nothing in the user's menu bar, and clicking menu items is simulated through their stable IDs.
- Capture must see a rebuild first. Start a pill recording if tray reports that no menu was captured.
- The processing status lasts only as long as the provider takes. Launch with `--provider-delay 1500` to read it with `$C tray`.
- Stopping through the tray delivers to the clipboard like any dictation. Do not run it while another delivery is in progress.
- Quit OpenYap runs normal shutdown and ends the driver app. Use `$C stop` afterward to retain artifacts and clean up.

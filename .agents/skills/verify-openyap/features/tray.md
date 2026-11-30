# Tray

The tray toggles recording, shows recording or processing status, opens pages, and quits OpenYap. Closing the main window keeps the app running.

## Sub-features

- `tray-toggle` uses Start Dictation or Stop Dictation from the same state as the pill.
- `tray-status` shows a disabled recording or processing line.
- `tray-pages` opens History, Settings, or the last main-window page.
- `tray-close` reopens a hidden window while the pill stays available.

## How to get to it (user POV)

- Click the OpenYap icon in the macOS menu bar.
- Close the main window and reopen it through the tray or Dock icon.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, `$C doctor`, and `$C configure-models`.

- **Prime capture.** Start recording from the pill, then `$C tray`. It lists toggle as Stop Dictation and a disabled Recording… item. The driver captures menu rebuilds at Electron's boundary.
- **Cancel.** Run `$C click --window pill --role button --name "Cancel recording"` and `$C tray`. Toggle becomes Start Dictation.
- **Navigate.** Run `$C tray --id history` and `$C wait --role heading --name History`. Then `$C tray --id settings` and wait for Settings.
- **Reopen.** Run `$C close-window`, `$C windows`, `$C tray --id open`, and `$C windows`. The main window becomes visible with the same page.
- **Toggle.** Run `$C tray --id toggle`, wait for the pill's recording state, and cancel from the pill.
- **Proof.** Capture `$C screenshot --path tray/settings.png` and `$C snapshot --path tray/settings.aria.txt`; retain the tray and windows command results in actions.jsonl.

## Gotchas

- Background runs use an empty tray image. They draw nothing in the user's menu bar, and clicking menu items is simulated through their stable IDs.
- Capture must see a rebuild first. Start a pill recording if tray reports that no menu was captured.
- Quit OpenYap runs normal shutdown and ends the driver app. Use `$C stop` afterward to retain artifacts and clean up.

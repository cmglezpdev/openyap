# Logs

OpenYap keeps a local log of what its main process did, one JSON object per line, in `logs/` under its data folder. It writes a line when it starts, one line for each dictation that ends, and one for each error, crash or warning. A line holds counts and durations, never the dictated text. Help → Show Logs opens the folder in Finder.

## Sub-features

- `logs-file` writes one file per UTC day, `logs/YYYY-MM-DD.jsonl`, with `time`, `level`, `msg` and `version` on every line.
- `logs-started` writes `OpenYap started` with the Electron version, macOS version, architecture and whether the app is packaged.
- `logs-session` writes one line for each dictation that ends: `Dictation delivered` with `recordedSeconds`, `processingMs`, `target` and `words`, `Dictation delivered without cleanup` as a warning, `Dictation failed` as an error with its `step` and `failure`, or `Dictation cancelled`.
- `logs-private` never writes the dictated text, the prompt, or the window title.
- `logs-menu` adds Help → Show Logs to the application menu.

## How to get to it (user POV)

- Choose Help → Show Logs in the application menu.
- Open `~/Library/Application Support/openyap/logs/` in Finder.

## Driving it with control-openyap

Preconditions: `$C launch --final-text "Verified dictation text."`, `$C doctor`, and `$C configure-models`.

- **Started.** Run `$C files`. It lists `logs/<today>.jsonl` and prints `userData`. Run `cat "<userData>/logs/"*.jsonl`. The first line has `"msg":"OpenYap started"`, `"level":"info"`, and `"packaged":false`.
- **Dictate.** Run `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, `$C click --window pill --role button --name "Confirm recording"`, and `$C sessions --wait-state delivered --count 1`.
- **Session line.** Run `cat "<userData>/logs/"*.jsonl` again. One new line has `"msg":"Dictation delivered"`, the session's `sessionId` from `$C sessions`, `"words":3`, `"target":{"bundleId":"test.clipboard",…}`, and numbers for `recordedSeconds` and `processingMs`.
- **Private.** Run `grep -ci "verified\|hello" "<userData>/logs/"*.jsonl`. It prints `0`, so neither the cleaned text nor the raw transcript is in the log.
- **Failed and cleanup lines.** Run `$C provider --cleanup-error "cleanup offline"` and dictate again. The new line is `"level":"warn"`, `"msg":"Dictation delivered without cleanup"`, `"failure":{"reason":"http","status":400}`, and no `cleanup offline` text. Run `$C provider --clear --transcription-error "provider down"` and dictate again. The new line is `"level":"error"`, `"msg":"Dictation failed"`, `"step":"transcribing"`, `"failure":{"reason":"http","status":400}`, and no `provider down` text. Start a recording and click `Cancel recording`. The new line is `"msg":"Dictation cancelled"`.
- **Menu.** Run `$C app-menu`. The last item is Help, with Show Logs in its submenu.
- **Proof.** Keep the `cat` output in the report. Run `$C stop`. It deletes the user data, logs included, so read the lines before you stop.

## Gotchas

- The log lives under the config folder, so this instance writes to its own temporary `userData`, never to the user's real log. `pnpm dev` writes to `.openyap-dev/logs/`.
- Do not click Show Logs. It opens a Finder window, which takes focus in front of the user's work. `$C app-menu --id` only clicks About.
- Lines also reach the terminal that started the app, so a dev run prints them as before.
- Retention, day rollover, an unwritable folder and the session-line rules are covered by `src/main/app/log.test.ts` and `src/main/app/log-sessions.test.ts`.

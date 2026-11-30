# History

History lists spoken dictations newest first, with their text, delivery app, project, errors, and available recovery actions.

## Sub-features

- `history-retry` retries a failed dictation with its saved audio, preserving one row.
- `history-redo` cleans or transcribes a delivered cleanup failure without pasting again.
- `history-copy` copies the row's text. The row status shows Copied for 2 seconds.
- `history-live` refreshes changed rows without replacing focus or scroll; Show more adds 50 rows.
- `history-expand` expands long text.

## How to get to it (user POV)

- Choose History in the sidebar or tray.
- Open OpenYap after configuring transcription. History is the first page when no page is remembered in the URL.

## Driving it with control-openyap

Preconditions: Build, then `$C launch --transcription-error "Transcription unavailable"` and `$C doctor`.

- **Configure.** Run `$C configure-models`, then `$C click --role link --name History`.
- **Record.** Run `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, and `$C screenshot --window pill --path history/recording.png`. Confirm with `$C click --window pill --role button --name "Confirm recording"`.
- **Failure.** Run `$C sessions --wait-state failed`, `$C wait --role button --name Retry`, `$C files`, `$C screenshot --path history/failed.png`, and `$C snapshot --path history/failed.aria.txt`. One failed row and one retained recording are visible.
- **Recover.** Run `$C provider --clear`, `$C clipboard`, and `$C click --role button --name Retry`.
- **Proof.** Run `$C sessions --wait-state delivered`, `$C wait --css '[data-history-id]' --count 1 --has-text "Hello OpenYap."`, `$C files`, `$C requests`, `$C clipboard`, `$C screenshot --path history/delivered.png`, and `$C snapshot --path history/delivered.aria.txt`. One delivered row names Clipboard test and test.clipboard; recordings are gone; the clipboard fingerprint is restored.
- **Redo.** For a separate run use `$C launch --cleanup-error "Cleanup unavailable"`, configure, and dictate. Open History, run `$C provider --clear`, then `$C click --role button --name "Clean again"` or `$C click --role button --name "Transcribe again"`. Text updates and audio disappears, with no new delivery in `$C sessions` and the same clipboard fingerprint.
- **Copy.** Run `$C click --role button --name Copy` then `$C clipboard --equals "Hello OpenYap."`.

## Gotchas

- Retry and Paste again paste into the app in front when they finish. If that is OpenYap, they paste into the app used before it. This instance replaces the paste with clipboard-only delivery.
- Clean again and Transcribe again only update history. They never add a new pill session.
- If several rows have the same button, narrow with `--css '[data-history-id="<id>"] button'` or start from an empty instance.
- Copy changes the real system clipboard. Use it only when verifying Copy explicitly.

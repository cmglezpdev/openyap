# History

History lists spoken dictations newest first, with their text, delivery app, project, errors, and available recovery actions.

## Sub-features

- `history-retry` turns a dictation that failed at transcription into text from its saved audio, in the same row and without pasting.
- `history-redo` cleans a cleanup failure or transcribes a settled row with retained audio, without pasting.
- `history-copy` copies the row's text. The row status shows Copied for 2 seconds.
- `history-live` refreshes changed rows without replacing focus or scroll; Show more adds 50 rows.
- `history-expand` expands long text with `Expand text` and collapses it with `Show less`.

## How to get to it (user POV)

- Choose History in the sidebar or tray.
- Open OpenYap after configuring transcription. History is the first page when no page is remembered in the URL.

## Driving it with control-openyap

Preconditions: Build, then `$C launch --transcription-error "Transcription unavailable"` and `$C doctor`. In a running instance, `$C provider --transcription-error "Transcription unavailable"` sets the same error.

- **Configure.** Run `$C configure-models`, then `$C click --role link --name History`.
- **Record.** Run `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, and `$C screenshot --window pill --path history/recording.png`. Confirm with `$C click --window pill --role button --name "Confirm recording"`. Keep the `id` that `wait-audio` returns: it is the row's `data-history-id`.
- **Failure.** Run `$C sessions --wait-state failed`, `$C wait --role button --name Retry`, `$C files`, `$C screenshot --path history/failed.png`, and `$C snapshot --css '[data-history-id="<id>"]' --path history/failed.aria.txt`. The row says Failed with the provider error, `Copy` is disabled, and one recording is retained.
- **Recover.** Run `$C provider --clear`, `$C clipboard`, and `$C click --css '[data-history-id="<id>"] button:text-is("Retry")'`.
- **Proof.** Run `$C wait --css '[data-history-id="<id>"]' --has-text "Hello OpenYap."`, `$C files`, `$C requests`, `$C clipboard`, `$C screenshot --path history/recovered.png`, and `$C snapshot --css '[data-history-id="<id>"]' --path history/recovered.aria.txt`. The row says Ready to copy and names no app; its recording is kept; the clipboard fingerprint is unchanged; `$C sessions` lists that id with `recording`, `transcribing`, and `failed` only.
- **Redo.** Run `$C provider --cleanup-error "Cleanup unavailable"` and dictate twice. Each row says Delivered with the raw text, `Cleanup failed: HTTP 400: Cleanup unavailable`, and the buttons `Clean again` and `Transcribe again`. `$C files` lists both recordings. Run `$C provider --clear`, then `$C click --css '[data-history-id="<id>"] button:text-is("Clean again")'` on one row and the same with `Transcribe again` on the other. Wait for `--has-text "Hello OpenYap."` on each row. The rows still say Delivered and keep the app line, the error line and `Clean again` button are gone, `Transcribe again` stays, the recordings stay, `$C sessions` has no new session, and the clipboard fingerprint is the same.
- **Copy.** Run `$C click --css '[data-history-id="<id>"] button:text-is("Copy")'`, `$C wait --css '[data-history-id="<id>"] [role=status]' --text-is Copied`, and `$C clipboard --equals "Hello OpenYap."`. The output has `equals: true`.
- **Expand.** Run `$C provider --final-text "<text over 350 characters>"`, dictate once, then `$C click --role button --name "Expand text"`. `$C attr --role button --name "Show less" --attr aria-expanded` returns `true`. Capture `$C screenshot --path history/expanded.png`.

## Gotchas

- Proven through `control-openyap` on commit `eecb84a`: every bullet above. `Show more` needs more than 50 rows, which takes 51 dictations here, and has not been run through this driver. `tests/e2e/history.spec.ts` covers it.
- Retry, Clean again, and Transcribe again only update history. They never paste and never add a pill session.
- Rows share button names. `--role button --name Copy` matches every row and fails once there are two. Narrow with `--css '[data-history-id="<id>"] button:text-is("<name>")'`. A bare `[data-history-id="<id>"] button` matches all of the row's buttons and fails too.
- `$C clipboard --equals` returns `ok: true` even when the text differs. Read `equals`.
- Copy changes the real system clipboard. Use it only when verifying Copy explicitly, and tell the user it replaced their clipboard.
- `$C provider --clear` removes the errors but keeps a `--final-text` or `--raw-text` you set. Set the text again to change it back.
- Delivered and recovered recordings stay until the user deletes the audio or its history row. Re-transcribing without a cleanup model uses the raw transcript as final text.

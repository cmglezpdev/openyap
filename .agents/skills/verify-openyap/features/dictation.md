# Dictation

Dictation lets a user record speech from the pill, confirm it, and get the transcribed and cleaned text delivered to the focused app, with the clipboard restored afterward.

## Sub-features

- `dictation-record` starts a recording and shows live audio bars with Cancel and Confirm controls.
- `dictation-deliver` transcribes, cleans up, delivers the text, and keeps the audio file until the user deletes it.
- `dictation-raw` delivers the raw transcript when no Cleanup model is saved.
- `dictation-cancel` discards a recording with no audio file and no provider request.
- `dictation-overlap` starts a second recording while the first is still processing.
- `dictation-clipboard` leaves the user's clipboard as it was before the delivery.

## How to get to it (user POV)

- Click the pill capsule (`Start recording`), then click the check button (`Confirm recording`).
- Focus the pill with the keyboard and press Enter or Space.
- Press the Toggle hotkey (default `Option + D`) once to start and once to stop.
- Hold the Hold hotkey (default `Right Option`) and release it.
- Choose Start Dictation in the tray menu, then Stop Dictation. See [tray.md](./tray.md).

## Driving it with control-openyap

Preconditions:

- `$C launch --final-text "Verified dictation text."` and `$C doctor` reports `ok: true`.
- `$C configure-models` returned `ok: true`. For `dictation-raw` use `$C configure-models --roles Transcription`.
- `$C wait --window pill --css .capsule --attr-is data-configured=true` passes.

- **Clipboard before.** Note the clipboard fingerprint. Run `$C clipboard`. Keep the `sha256`.
- **Record.** Click the pill. Run `$C click --window pill --role button --name "Start recording"`, then `$C wait --window pill --css '[data-state="recording"]' --count 1` and `$C wait-audio`. The capsule shows `Cancel recording`, the bars, and `Confirm recording`. Capture `$C screenshot --window pill --path dictation/recording.png` and `$C snapshot --window pill --path dictation/recording.aria.txt`.
- **Confirm.** Click the check button. Run `$C click --window pill --role button --name "Confirm recording"`. The session dot changes from `recording` to `transcribing` and the capsule shows `Transcribing…`, `Cleaning up…`, then `Pasting…`.
- **Delivered.** Wait for the delivery. Run `$C sessions --wait-state delivered`. The session passes through `recording`, `transcribing`, `cleaning`, `ready`, `delivering`, `delivered`. The `delivered` entry has `finalText` `Verified dictation text.` and `target.bundleId` `test.clipboard`. Then `$C wait --window pill --css '[data-session-id]' --count 0` passes and the pill is idle.
- **Provider calls.** Run `$C requests`. Besides one `GET /models` for each role that was configured, it lists one `POST /audio/transcriptions` with a body over 1000 bytes and one `POST /chat/completions`, both with the saved key's last four characters. For `dictation-raw` there is no `/chat/completions` and `finalText` equals the launch `--raw-text` (default `hello open yap`). The session still passes through `cleaning`.
- **Audio kept.** Run `$C files`. Each delivered dictation keeps its `recordings/<id>.webm` file.
- **Clipboard after.** Run `$C clipboard --equals "Verified dictation text."`. `equals` is false and `sha256` matches the value from before.
- **Cancel.** Start again, then click the cross. Run `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, `$C click --window pill --role button --name "Cancel recording"`, and `$C wait --window pill --css '[data-presentation="idle"]' --count 1`. `$C sessions` shows the new session ending in `cancelled` with no `transcribing`. `$C files` has no new recording and `$C requests` has no new POST.
- **Overlap.** Launch with `--provider-delay 2000`. Record, run `$C wait-audio`, and confirm, then run `$C wait --window pill --css '[data-state="transcribing"]' --count 1` and click `Start recording` again. `$C wait --window pill --css '[data-session-id]' --count 2` passes. Run `$C wait-audio`, confirm the second, and run `$C sessions --wait-state delivered --count 2 --timeout 20000`. `--count` is the number of delivered sessions since launch, so add the ones delivered earlier in the run. The first session is delivered before the second.
- **Proof.** Run `$C screenshot --window pill --path dictation/idle.png` and keep `actions.jsonl`. The proof is the recording screenshot, the `delivered` session, the two provider POSTs, the retained recording, and the unchanged clipboard hash.

## Gotchas

- Confirming before `wait-audio` passes ends with the error notice `No audio detected` and no provider request. That is the silence path, not a failure of delivery.
- The pill body is a button only while idle or processing. While recording it is a group, and only the cross and check are buttons.
- Delivery here writes to the clipboard and restores it. It does not send a paste keystroke. Real paste into an app is proven with `node scripts/live-paste.mjs textedit`, which takes focus and needs Accessibility permission.
- The Toggle and Hold hotkey entry points do not fire in this instance. Report them as not driven, or run `node scripts/live-hotkey.mjs` when the user allows it.
- A `failed` session at `transcribing` keeps its audio file in `recordings/`. So does a session delivered after a failed cleanup: the pill shows `Cleanup failed: <reason>. The raw transcript was pasted.` and History offers `Clean again`. A session delivered with no cleanup error keeps its recording too. Cancelling adds no recording.
- If the user copies something during the 80 ms delivery window, the clipboard hash changes for a reason unrelated to OpenYap. Rerun the step before reporting a clipboard failure.
- The cleanup step is skipped silently when no Cleanup model is saved. Check `requests`, not the pill label, to tell which path ran.

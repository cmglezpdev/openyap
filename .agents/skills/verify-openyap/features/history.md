# History

- Rows share button names. Scope with `--css '[data-history-id="<id>"] button[aria-label="Copy"]'`, or `button:text-is("Retry")` for the ones with text. `Dictation actions` opens the row's menu.
- Make a failed row with `$C provider --transcription-error "Unavailable"`, or `--cleanup-error` for one that offers `Clean again`. Run `$C provider --clear` before the retry.
- Retry, Clean again and Re-transcribe change the row and never paste: the clipboard hash and the sessions stay the same.
- The raw view shows changes only when `--raw-text` and `--final-text` differ.
- Undo of a delete lasts 5 seconds, and the recording stays on disk until then. `Clear all` counts hidden rows too.
- `$C loading-screenshot --path history/loading.png` captures the skeletons.
- `$C clipboard --equals` stays `ok: true` when the text differs. Read `equals`.
- The driver cannot insert old rows. `src/main/storage/history.test.ts` covers paging and `src/main/ipc/app-history.test.ts` covers search over the full history.

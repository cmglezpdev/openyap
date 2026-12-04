# History

History groups dictations by day in separate cards, with searchable text, app and project filters, an amber raw diff, recovery actions, and controls for retained audio and deletion.

## Sub-features

- `history-list` groups by local day, refreshes relative times, and shows the exact timestamp on card hover or keyboard focus. Show more adds 50 rows without replacing existing cards.
- `history-search` searches all saved text after a short debounce. Command+F or Control+F focuses search only while History is active.
- `history-filter` filters by apps and projects in a menu with counts, checkbox items, and removable badges.
- `history-raw` switches the same card between Clean and Raw transcript. Removed words are struck, added words are highlighted, and a legend explains both.
- `history-retry` retries failed transcription from retained audio, without pasting. Clean again recovers cleanup failures. Re-transcribe replaces the same card's text without pasting.
- `history-copy` copies text using the icon named Copy and shows a check for 1.5 seconds. Expand text and Show less control long text.
- `history-delete` collapses a card and offers Undo for 5 seconds. Clear all confirms deletion of texts and audio, including hidden rows.
- `history-storage` shows retained audio size. Delete audio, keep texts opens a confirmation dialog and has no Undo.
- `history-loading` uses the real card borders, paddings, footer icons, and action placeholders with skeleton text and values. Empty history and no results have separate messages.

## How to get to it (user POV)

- Choose History in the sidebar or tray.
- Open OpenYap after configuring transcription. History is the first page when no page is remembered in the URL.

## Driving it with control-openyap

Preconditions: Build, then `$C launch --instance history --provider-delay 1200 --raw-text "um send the update today" --final-text "Send the update today."` and `$C doctor --instance history`. Add `--instance history` to every command below. Select sound Off before recording with `$C click --role link --name Settings` and `$C click --section Sound --role radio --name Off`.

- **Configure and empty.** Run `$C configure-models`, `$C click --role link --name History`, and `$C screenshot --path history/empty.png`. The page says No dictations yet.
- **Record.** Run `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, and `$C click --window pill --role button --name "Confirm recording"`. Keep the returned id. Run `$C sessions --wait-state delivered --count 1`, `$C files`, and `$C screenshot --path history/default.png`. The row has text and a retained recording.
- **Hover and raw.** Run `$C hover --css '[data-history-id="<id>"]'` and `$C screenshot --path history/hover.png`. The exact timestamp appears beside the relative time. Run `$C click --css '[data-history-id="<id>"] button:text-is("Raw transcript")'` and `$C screenshot --path history/raw.png`. The card is amber, with removed and added words. Clean returns to the final text.
- **Menu and redo.** Run `$C click --css '[data-history-id="<id>"] button[aria-label="Dictation actions"]'` and `$C screenshot --path history/menu.png`. Re-transcribe, Reveal in Finder, and Delete appear. Run `$C click --role menuitem --name Re-transcribe`, capture `history/transcribing.png` while busy, then wait for the original text with `$C wait --css '[data-history-id="<id>"]' --has-text "Send the update today."`. `$C requests` shows another transcription, and `$C sessions` has no new session. Reveal is named Show in Explorer on Windows and Show in file manager on Linux.
- **Failure and recovery.** Set `$C provider --transcription-error "Unavailable"` and dictate again. The new row shows Failed, its error, and Retry. Run `$C provider --clear`, `$C clipboard`, and `$C click --css '[data-history-id="<failed-id>"] button:text-is("Retry")'`. Wait for Ready to copy on that row, then read files, requests, and clipboard again. The recording stays and nothing is pasted. For cleanup failure, use `$C provider --cleanup-error "Unavailable"`, dictate, clear the error, and click Clean again on that row.
- **Copy and expand.** Run `$C click --css '[data-history-id="<id>"] button[aria-label="Copy"]'`, `$C wait --css '[data-history-id="<id>"] [role=status]' --text-is Copied`, and `$C clipboard --equals "Send the update today."`. A check replaces Copy. For a long provider final text, Expand text shows every line and Show less collapses it.
- **Search and no results.** Run `$C press --key Meta+f` and `$C fill --role textbox --name "Search dictations" --value update`. Capture `history/search.png`. Search for `nothing matches`, wait for No dictations found, and capture `history/no-results.png`. Clear search empties only search. The empty state's Clear filters clears both search and filters.
- **Filter.** Run `$C click --role button --name Filter`, `$C screenshot --path history/filter.png`, and `$C snapshot --path history/filter.aria.txt`. Click a `menuitemcheckbox` by its app or project name with `--loose`, then Escape. Failed rows without an app disappear. Remove the active badge or choose Clear filters to restore them.
- **Delete and Undo.** Open a row's Dictation actions, choose `$C click --role menuitem --name Delete`, and wait for `$C wait --text "Dictation deleted"`. Capture `history/delete-toast.png`, then run `$C click --role button --name Undo`. The same id returns. Files remain until the five-second Undo window expires.
- **Storage.** Run `$C click --role button --name "Audio storage"`, capture `history/storage.png`, then click Delete audio, keep texts. Wait for the dialog Delete all audio? and capture `history/storage-confirm.png`. Cancel leaves files intact. Reopen that step and click Delete audio. `$C files` has no recordings, text remains, and the row menu disables both audio actions with No audio saved.
- **Clear.** Run `$C click --role button --name "Clear all"` and capture `history/clear-dialog.png`. The dialog names texts, audio, total dictations, and MB, including filtered rows. Cancel preserves them. Delete everything makes cards leave and returns to empty history. Reload and files confirm the deletion persists.
- **Loading and narrow.** Run `$C loading-screenshot --path history/loading.png` with History selected. It reloads, pauses renderer timers before the history request, finishes finite entrance motion, captures the real skeletons, and resumes. Run `$C resize --width 600 --height 540`; the window honors its 780 px minimum. `$C shell` must show page scrollWidth equal to clientWidth. Capture `history/narrow.png`, then restore `$C resize --width 1200 --height 860`.
- **Themes and sidebar.** Select Gradient, Graphite, and Noise in Settings' Appearance section through their radios (`$C click --section Appearance --role radio --name Noise`). Return to History and capture each. Click Sidebar, run `$C shell`, and capture `history/sidebar-hidden.png`. Stop with `$C stop` after proof.

- **Copy feedback expiry.** After Copy shows Copied, capture it, then run `$C wait --css '[data-history-id="<id>"] [role=status]' --text-is ""`. Capture the cleared status and check the clipboard text. A second Copy restarts the feedback duration.

## Gotchas

- Verified through the isolated driver in `tarjetas`, `tarjetas2`, and `tarjetas-final` runs: varied dictations, errors, retry, raw, filtering, search, delete/Undo, storage confirmation, clear, themes, minimum width, and loading. PNGs and action logs live in each run's `verify-artifacts` folder.
- The driver uses a fake microphone tone, local fake provider, and clipboard-only paste. It does not prove real provider behavior, real paste, or global hotkeys. Sound Off is required before dictations.
- The stock driver creates a fresh temporary database at launch and deletes it at stop. It cannot stop and relaunch the same data directory, so older SQLite fixtures were not inserted. Pure date tests cover older dates. `src/main/storage/history.test.ts` covers the 50-row page boundary and `src/main/app-history.test.ts` covers search over the full history.
- Rows share button names. Narrow Copy, Retry, Clean again, Raw transcript, and Dictation actions with the row's data-history-id. Icon Copy has an aria-label and no visible text.
- Re-transcribe failures appear as a toast. Existing transcription and cleanup errors stay on the card until recovery succeeds. Settled delivered cards have no Delivered label.
- `$C sessions --wait-state delivered --count n` counts all delivered sessions since launch. Increase n for each delivery, or wait on the newest row's text instead.
- `$C clipboard --equals` reports `ok: true` even if text differs. Read equals. Explicit Copy replaces the real clipboard; ordinary deliveries restore it.
- Storage sizes use decimal MB. A total under 1 MB shows in KB.

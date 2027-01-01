# Dictionary

Launch with `$C configure-models --roles Transcription` to keep the "no cleanup model" notice, and with both roles otherwise.

- An empty dictionary with one section has no add input. Click `Add Claude Code` first. With more sections, each one has its input and that button is gone.
- `Add word to <section>` takes one word or a list, split on commas, semicolons, tabs and new lines. `Find a word` never adds on Enter.
- Read the result from `$C settings`: every edit saves the whole dictionary array, and section order comes from that array. The sort toggle only changes how chips show inside a section.
- Move a word with `$C drag-to --role option --name Katana --to-role group --to-name Work --over-path dictionary/drag.png`. Reorder a section with `$C drag-to --group Work --css '[data-section-header]' --to-group Notes --to-css '[data-section-header]'`. It reports `over: null` even when the section moved. While a search is active, `[data-section-header]` has `data-drag-disabled=true`.
- Box selection starts after 4 px of movement in empty board space, so start `$C box-drag` between chips: `$C rect` gives the coordinates, which depend on the window size and a pinned sidebar. `--key-before-up Escape` cancels it, and `--hold-ms 2000` near an edge scrolls the board. `selected` in the output is from before that key: count `[role=option][aria-selected=true]` instead.
- Shift-box adds instead of toggling, unlike Finder. That is on purpose.
- An empty section deletes without a dialog. A section with words asks, and Undo puts it back at its index.
- A folded section with a match opens during a search and folds again after it. Folded words take no focus and join no selection.
- Input drafts survive sidebar navigation, but not a reload. Sort order and folded sections stay in local storage.
- Check the page at 780×540, the smallest window: header, add input, chips and footer fit without horizontal overflow.

Copy writes to the system clipboard. Check it with `$C clipboard --equals`. Separators, duplicates and limits are covered by `src/shared/dictionary/dictionary.test.ts`.

Not proven here: which words reach the speech model. `$C requests` shows no bodies. `src/main/models/pipeline.test.ts` covers it.

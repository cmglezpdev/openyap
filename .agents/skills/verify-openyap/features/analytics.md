# Analytics

Usage comes only from dictations you record, two requests each (transcription and cleanup), and from `Retry`, `Clean again` and `Transcribe` in History, which add their own. Never seed a database: `pnpm perf:analytics` covers 10,000 rows. For rows that differ, change the text between dictations with `$C provider --raw-text "…" --final-text "…"`. Six dictations fill more than one page of the requests table.

- The numbers have test ids: `total-words`, `total-requests`, `note-cost`, `table-range`, `request-text`. Rows are `[data-usage-id]`.
- `Words` is both a calendar metric and a sort button. Scope the sort with `--section Requests`.
- `Filters` gains a count in its name, so open it with `--loose`. Escape closes the nested chooser before the panel.
- A slider's input is covered by its thumb: click `--css '[data-slot="slider-thumb"] >> nth=6'` and use Shift+ArrowRight.
- `Same dictation` leaves two `request-text` elements for a moment. Wait for `--count 1`.
- Dates and day names follow the local calendar. On March 1 and 2, "30 days ago" is outside the two month grids.
- To check that a chart lost its hover, wait for `[data-slot="chart-bar"][data-on]` and `[data-slot="chart-tip"]` with `--count 0`.
- To watch a row open or close, add `--observe-css '[data-slot="collapsible-content"]' --samples 30 --path analytics/open.json` to the click.

Not proven here: a cost other than unknown, because the fake provider reports none. Do not call it zero.

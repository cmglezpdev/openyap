# UI polish tasks

Tasks for the UI polish pull requests. The first round, on `t3/pill-history-ui`, covers the pill, the History page, and the main window shell. The second round, on `t3/pages-redesign`, covers the sidebar groups, Analytics, Dictionary, the model pages, and Settings.

## Rules for every task

- Keep the current style: black and gray, the `--spring` and `--out` easings, and 12 px to 14 px text.
- Every control responds to hover and to press. Motion is small. Nothing loops unless work is in progress.
- With `prefers-reduced-motion`, every animation is off and every state stays readable.
- Every control works with the keyboard and has an accessible name.
- Build every main window control from a shadcn component in `src/renderer/app/components/ui`. Customize the component when the design needs it. Colors come from the theme variables in `globals.css`, so a theme changes every control at once.
- Popovers, menus, and the sidebar open with a small bounce. The bounce is softer than the one in the pill.

## Status

| Area | Prototype | Chosen variant |
| --- | --- | --- |
| Pill | [ui1-pill.html](prototypes/ui1-pill.html) | B, taller, with larger text. Shimmer and three bouncing dots replace the "…". |
| Shell | [ui1-shell.html](prototypes/ui1-shell.html) | B, with a larger page title. Themes: gradient (default), graphite, and noise. |
| History | [ui1-history.html](prototypes/ui1-history.html) | B, cozy, with amber for the raw text. |
| Sidebar groups | [ui2-app.html](prototypes/ui2-app.html#nav=1&page=analytics) | Navigation 1: Workspace, Models, and Settings at the bottom. |
| Analytics | [ui2-app.html](prototypes/ui2-app.html#nav=1&page=analytics) | A, overview then detail. |
| Dictionary | [ui2-app.html](prototypes/ui2-app.html#nav=1&page=dictionary) | A, board. |
| Speech to text, Cleanup, API keys | [ui2-app.html](prototypes/ui2-app.html#nav=1&page=cleanup) | A, list first. Prompt and test are a tab of Cleanup. |
| Settings | [ui2-app.html](prototypes/ui2-app.html#nav=1&page=appearance) | A, macOS rows on one page. |

The `ui2` prototype is built from [prototypes/ui2](prototypes/ui2) with `node docs/prototypes/ui2/build.mjs`. It keeps the rejected variants for history.

## Pill

- [x] **P1.** Reduce the side margins of the transcribing, cleaning, and pasting states to 14 px. Today the content has 26 px on each side.
- [x] **P2.** Make every state taller by about 4 px to 6 px, and raise the label from 12 px to 13 px.
- [x] **P3.** Remove the "…" from the label. The three bouncing dots take its place, next to the last letter and on its baseline.
- [x] **P4.** Animate the width when one label replaces another. `pillWindowSize` must know each width before the window grows.

## Shell

- [x] **S1.** Add an icon to each tab: History, Analytics, Dictionary, Prompt, and Settings.
- [x] **S2.** Add a button that hides the sidebar. Remember the choice between launches. Add the Command+B shortcut.
- [x] **S3.** Show the hidden sidebar as a floating card when the pointer reaches the left edge. It opens with a small bounce.
- [x] **S4.** Put the page inside one card. The sidebar sits on the background, not on a second card.
- [x] **S5.** Remove the Electron title bar. Place the window buttons inside the app and keep an area that drags the window.
- [x] **S6.** Keep the window buttons correct on Windows and Linux, where they are on the right.
- [x] **S7.** Keep the sliding tab marker, the page transition, and the icon animations from the prototype.
- [x] **S8.** Show the page title and a description in the card header, larger than in the prototype.
- [x] **S9.** Add a background theme to Settings: gradient, graphite, or noise. The default is gradient, with a soft corner.
- [x] **S10.** Dim the other bars of an Analytics chart while the pointer is over one bar.

## History: list

- [x] **H1.** Replace the current cards with separate cards grouped by day, with a footer of icons and values.
- [x] **H2.** Make Copy an icon. Show a check after a copy.
- [x] **H3.** Show relative dates with `date-fns`: "just now", "5 minutes ago", "5:35 PM", "Yesterday", "3 days ago", "a month ago".
- [x] **H4.** Show the exact date while the pointer or the keyboard focus is on the card.
- [x] **H5.** Show the word count, the cost, and the audio length. Hide each value that has no data.
- [x] **H6.** Keep the failed state, the recovered state, the cleanup error, and the retry actions.

## History: card menu

- [x] **H7.** Add a three-dot menu with Re-transcribe, Reveal in Finder, and Delete.
- [x] **H8.** Name the reveal action for the system: "Reveal in Finder", "Show in Explorer", or "Show in file manager". Disable it when the card has no audio file.
- [x] **H9.** Delete removes the card and its audio file.
- [x] **H10.** Re-transcribe uses the kept audio and shows progress on the card.
- [x] **H11.** Show the Clean and Raw switch at the bottom of the card, in amber, only when the final text differs from the raw text. The raw view marks the words that cleanup removed and the words that it added.

## History: toolbar

- [x] **H12.** Search the text of every dictation, not only the loaded page.
- [x] **H13.** Filter by the app that received the paste, and by project.
- [x] **H14.** Show the size of all audio files. Let the user delete the audio and keep the texts.
- [x] **H15.** Add **Clear all** with a confirmation step. It deletes the texts and the audio.
- [x] **H16.** Design the empty list and the empty search result. The loading state is the real card, with the same borders and icons, and a skeleton in place of each value.

## Data work behind the History page

- [x] **D1.** Keep audio after successful delivery and history recovery. The startup sweep removes released files from older databases only.
- [x] **D2.** Change the "Keep audio files after delivery" decision in `docs/plan.md`, the checked item for the success path, and the tests that assert an empty recordings folder.
- [x] **D3.** Extend `listHistory` with search, filters, raw text, words, cost, audio length, and audio presence. Count the shown text with the shared word segmenter. Read cost and audio length from `usage`.
- [x] **D4.** Add channels for delete, clear, delete audio, reveal, storage size, and filter options.
- [x] **D5.** Allow the `transcribe` action on settled delivered and recovered rows that have audio. Without a cleanup model, raw text becomes final text.

## Facts that limit the design

- Failed dictations have no app and no project, so a filter hides them.
- A dictation from before commit `75b3fba` has no cost and no audio length.
- A dictation delivered before D1 has no audio, so Re-transcribe and Reveal are not available for it.
- The `usage` table keeps its own copy of every transcript. A delete in `history` alone leaves the text in Analytics.

## Decisions

| Question | Answer |
| --- | --- |
| Does Delete also erase the transcript copy in `usage`? | Yes. Erase the text. Keep the cost and the word totals, so Analytics stays correct. |
| Does Clear all change Analytics? | Only the texts disappear. The `usage` row keeps its cost, words, seconds, app, and project. |
| Does the kept audio expire? | No. It stays until the user deletes it. |
| Can the user undo Delete? | Yes, for 5 seconds. |
| Can the user undo "Delete audio"? | No. The button asks for confirmation. |
| How does the time read inside a day group? | Relative for today. The hour for other days, so "Yesterday" does not repeat under its own heading. |
| Which Clear all confirmation? | A dialog. Press-and-hold is hard to discover. |
| Why does the sidebar list the three model pages instead of one Models page with tabs? | One click to each, and the sidebar is not half empty. Move them into one page when the Workspace group grows. |
| Does a prompt test count in Analytics? | No. Its result shows its own time and cost. Dictated test audio does not count either. |
| Does OpenYap still remove keys that no model uses? | No. Keys have names and stay until the user deletes them. Delete has Undo. |
| Where do model prices come from? | The public Vercel AI Gateway list. A compatible server has no prices, so the list shows a dash. |
| What left Analytics? | Text search, the record ID filter, cumulative cost, year groups, and the comparison by kind. |
| What does Re-transcribe replace? | The text of the same card. It never pastes. Its cost adds to the card. |

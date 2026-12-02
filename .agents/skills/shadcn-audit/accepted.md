# Accepted design choices

The audit reports none of these. Add a line when the user keeps a finding as it is: the file, what stays, and why.

- `src/renderer/app/dictionary/DictionaryPage.tsx`, `src/renderer/app/dictionary/BoardChip.tsx`: `role="listbox"`, `role="option"` and `aria-selected`. The board selects many words that wrap over lines, and no shadcn component does that. Select opens a menu and holds one value.
- `src/renderer/app/settings/Projects.tsx`: the two `<button>`s passed to `render` of `Item`. The Item gives the look, and the element makes the row a control.

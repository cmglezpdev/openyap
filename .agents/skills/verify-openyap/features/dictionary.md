# Dictionary

Dictionary keeps word chips in named sections. Add words through the dashed input at the end of each section. General is permanent. The top field searches across sections, and chevrons fold each section. Every edit saves at once for the cleanup model. Deletion offers Undo.

## Sub-features

- `dictionary-add` adds a trimmed word or a list split on commas, semicolons, tabs, and new lines into its section.
- `dictionary-duplicate` checks every section, ignoring case, and shows the existing spelling under the destination section.
- `dictionary-find` focuses with Cmd+F, hides sections without matches, and puts matching words first within each remaining section.
- `dictionary-fold` folds a section to its header and remembers the choice in local storage.
- `dictionary-edit` renames a word from its menu, with Enter on a focused chip, or by double click.
- `dictionary-selection` selects across open sections with Cmd-click, Shift-click, Shift-arrow, or Cmd+A, then copies or deletes the selection.
- `dictionary-remove` deletes with the Delete key, chip menu, or Remove button. Undo restores the original section and insertion position.
- `dictionary-sections` creates and renames sections inline, confirms deletion of sections with words, and restores sections with Undo.
- `dictionary-first-run` shows the Heard/Pasted illustration and an Add Claude Code button that adds to General. Typing in search on an empty dictionary offers Add to General.
- `dictionary-notice` explains that no cleanup model is selected and links to Cleanup.

## How to get to it (user POV)

- Choose Dictionary in the sidebar.
- Choose Choose model in the notice to leave for Cleanup.

## Driving it with control-openyap

Preconditions: Run `pnpm build`, `$C launch`, `$C doctor`, and `$C configure-models --roles Transcription`. This leaves the cleanup notice available. Run the steps in order. After a menu action, run `$C wait --css '[data-slot=dropdown-menu-content]' --count 0` before the next action. After Undo, run `$C shell` to let focus and layout settle. Target Undo by its toast text.

1. Open with `$C click --role link --name Dictionary`. `$C wait --text "Teach OpenYap your words"` and `$C wait --text "Words are fixed during cleanup. No cleanup model is selected."` pass. Capture `$C screenshot --path dictionary/first-run.png` and `$C snapshot --path dictionary/first-run.aria.txt`.
2. Click `$C click --role button --name "Add Claude Code"`. `$C wait --role option --name "Claude Code"` passes. `$C settings` shows only Claude Code in General.
3. Add through General with `$C fill --role textbox --name "Add word to General" --value " OpenYap "` and `$C press --key Enter`. `$C wait --role textbox --name "Add word to General" --value-is ""` passes. Without clicking, press KeyZ and wait for value `z` in that input. Escape clears it. Fill `Zod, Vercel; Güines` and press Enter. General has five words. Run `$C settings` to check their insertion order.
4. Fill `openyap` into Add word to General. `$C wait --css '[data-slot=field-error][role=status]' --text-is "Already here as OpenYap"` passes. Enter shows `$C wait --role alert --text-is "1 already there"`. Escape clears the input and message.
5. Create Work with `$C click --role button --name "New section"`, `$C fill --role textbox --name "Section name" --value Work`, and `$C press --key Enter`. `$C wait --role group --name Work` passes. Work has an empty add chip. Capture `$C screenshot --path dictionary/section-created.png`.
6. Click New section, fill ` general `, and press Enter. `$C wait --text "A section with that name already exists"` passes. Escape cancels. Click New section and press Enter with an empty name. `$C wait --role textbox --name "Section name" --count 0` passes. Create Personal projects with the commands from step 5.
7. Rename with `$C click --role button --name "Actions for Work"` and `$C click --role menuitem --name Rename`. Wait for Rename Work. Without clicking, press KeyT then KeyE. `$C wait --role textbox --name "Rename Work" --value-is te` passes. Fill Team and press Enter. General has no Actions button. `$C settings` shows that Team retains Work's id and index.
8. Run `$C fill --role textbox --name "Add word to Team" --value "API Token, Cursor, CMG, Project Nimbus"`. Capture `$C screenshot --path dictionary/adding-to-team.png`, then press Enter. Team has four words and General has five. Fill `cmg` into General's add input. The status reads Already here as CMG. Enter shows 1 already there under General. Escape clears it. `$C settings` confirms both sections' words.
9. Click `$C click --role button --name "A to Z"`, then `$C click --role button --name Newest`. Words sort within each section. Section order stays General, Team, Personal projects.
10. Fold with `$C click --role button --name "Toggle Personal projects"`. `$C wait --role button --name "Toggle Personal projects" --attr-is aria-expanded=false` and `$C wait --role textbox --name "Add word to Personal projects" --count 0` pass. Capture `$C screenshot --path dictionary/three-sections-folded.png`. Reload and check the same aria-expanded value. Click the chevron again and wait for its add input.
11. Add Claude notebook into Personal projects. Press Meta+f, KeyC, then KeyL without clicking search. `$C wait --role textbox --name "Find a word" --value-is cl` passes. General and Personal projects remain. `$C wait --role group --name Team --count 0` passes. Claude Code is first in General, with other words dimmed after it. Capture `$C screenshot --path dictionary/search-across-sections.png` and `$C snapshot --path dictionary/search.aria.txt`.
12. Press ArrowDown then Enter. `$C wait --role textbox --name "Edit Claude Code"` passes. Escape cancels editing. Click Find a word and press Escape. Search clears and all sections return. Fill Find a word with New term and press Enter. No word is added. Click `$C click --role button --name "Add to General"`. New term appears in General and search clears.
13. Right-click OpenYap with `$C click --role option --name OpenYap --button right`, then choose `$C click --role menuitem --name Edit --loose`. Wait for Edit OpenYap. Press KeyZ and check value `z`, then KeyO and check `zo`, without clicking the editor. Capture dictionary/word-editor.png, then Escape. The original stays. Edit Zod the same way, fill Zod 4, and Enter. `$C settings` shows Zod 4 in General.
14. Right-click Zod 4 and choose Copy. `$C clipboard --equals "Zod 4"` reports equals true. Right-click Vercel and choose Delete with `--loose`. Wait for Vercel count 0. Restore with `$C click --css '[data-sonner-toast]:has-text("Deleted Vercel") [data-action]'`, then wait for Vercel and run shell.
15. Click Find a word and press ArrowDown. `$C wait --css ':focus' --attr-is 'aria-label=New term'` passes. Delete removes New term. Hover Vercel, click Remove Vercel, and wait for its count 0.
16. Click Claude Code, the last General chip in Newest order. Press Shift+ArrowRight. `$C wait --text "2 selected"` passes. Meta+c copies Claude Code and Project Nimbus separated by a newline. Check with `$C clipboard --equals` and that two-line value. Delete removes both. Restore with `$C click --css '[data-sonner-toast]:has-text("Deleted 2 words") [data-action]'`. Both return to their sections and insertion positions. Run shell.
17. Click OpenYap, then Cmd-click Cursor using `$C keydown --key Meta`, `$C click --role option --name Cursor`, and `$C keyup --key Meta`. Cmd-click OpenYap the same way. Two words select across sections. Escape clears. Click Claude Code, hold Shift, click Project Nimbus, and release Shift. Two words select again. Escape clears.
18. Click Claude Code and press ArrowDown. Run shell, then read `$C attr --css ":focus" --attr aria-label`. A Team word in the nearest column receives focus. Press Enter and wait for its Edit input. Escape cancels. ArrowUp returns to a General word. Run shell before another key press.
19. Open Actions for Team and choose Delete with `--loose`. `$C wait --role alertdialog --has-text "Delete Team and its 4 words?"` passes. Capture dictionary/section-delete-confirm.png. Cancel keeps Team. Reopen Delete and click Delete section. Team disappears. Capture dictionary/section-deleted.png and run settings. Restore with `$C click --css '[data-sonner-toast]:has-text("Deleted Team") [data-action]'`. Team returns between General and Personal projects with four words in their original order. Capture dictionary/section-restored.png and dictionary/section-restored.aria.txt. Run settings and shell.
20. Create Empty section. Delete it through its Actions menu. It disappears without a dialog. Restore with `$C click --css '[data-sonner-toast]:has-text("Deleted Empty section") [data-action]'`. Reload, wait for Team, and run settings. Capture dictionary/sections-saved.png.
21. Click Choose model and wait for the Cleanup heading. Return to Dictionary. Click OpenYap, press Meta+a, then Delete. No word chips remain. Run settings. Delete the empty Team, Personal projects, and Empty section through their menus. The first-run illustration returns. Capture dictionary/empty-again.png and run settings to check that only empty General remains. Fill Find a word with Veta. `$C wait --role button --name "Add to General"` passes. Click it, run settings to see Veta in General, then delete Veta. Run `$C stop`.
22. Start a separate size run with `$C launch --instance dictionary-size`, `$C doctor --instance dictionary-size`, `$C configure-models --instance dictionary-size`, and `$C click --role link --name Dictionary --instance dictionary-size`. Pass `--instance dictionary-size` to every remaining command. Resize with `$C resize --width 1200 --height 860`, then run shell. `$C rect --css '.shell-page:not([hidden]), .shell-page:not([hidden]) main > div'` reports client heights 770 and 742. Capture dictionary/large-window.png.
23. Resize to 800×540 and run shell and rect again. Heights are 450 and 422. The board is 28 px shorter than the scroller, with a 240 px minimum. Capture dictionary/first-run-minimum.png. Click Add Claude Code. Create Personal projects and development notes. Fill its Add word to Personal projects and development notes input with OpenYap and press Enter. The heading, add input, chip, and footer fit without horizontal overflow. Capture dictionary/minimum-window.png and dictionary/minimum-window.aria.txt, then run settings.
24. Visit History, Analytics, Speech to text, Cleanup, API keys, and Settings with `$C click --role link --name "<page>"`. Run shell, inspect `$C rect --css '.shell-page:not([hidden])'`, and capture each page. The scroller stays 450 px high. Return to Dictionary, then run `$C stop --instance dictionary-size`.

## Gotchas

- Menu items include shortcuts in their accessible names. Use `--loose` for Edit and Delete.
- Menus restore focus after closing. Wait for their content to unmount before another keyboard action. Let Undo settle with shell.
- Copy writes to the system clipboard. Check with `$C clipboard --equals` and avoid simultaneous dictation delivery.
- Add inputs keep focus after adding. Escape clears that input. Find a word never adds on Enter.
- Search keeps all words in matching sections, with matches first and other chips dimmed. Sections without a match disappear. While searching, a folded section with a match opens. Clearing the search folds it again.
- Selection and arrow navigation use visible chips in open sections. Folded words cannot receive keyboard focus or join a new range.
- Duplicate matching ignores case. A word over 100 characters or a 1001st word is refused under the destination section.
- The recipe fills lists and presses Enter. It does not paste through the clipboard. `src/renderer/app/dictionary/words.test.ts` covers separators, global duplicates, limits, section search ordering, and save rollback.
- Mutations save the whole dictionary array. A queued add falls back to General if its section creation fails.
- Input drafts survive sidebar navigation, but not reload. Sort order and folded section ids stay in local storage, with defaults when storage is unavailable.
- This recipe does not drive drag and drop, global hotkeys, a real provider, or paste into another app.

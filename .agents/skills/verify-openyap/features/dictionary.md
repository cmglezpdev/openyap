# Dictionary

Dictionary groups word chips into named sections. General is permanent. The section picker chooses where new words go. One field adds, pastes and finds words. Every change saves at once for the cleanup model, a rejected save restores the previous list, and a delete offers Undo.

## Sub-features

- `dictionary-add` adds a trimmed word, or a list split on commas, semicolons, tabs, and new lines, with Enter.
- `dictionary-duplicate` refuses a word that matches an entry ignoring case, with an alert.
- `dictionary-find` filters the board while typing and moves matches first.
- `dictionary-edit` renames a word from its menu, with Enter on a focused chip, or by double click.
- `dictionary-remove` deletes a word with the Delete key, the chip's menu, or its `Remove <word>` button, and `Undo` brings it back.
- `dictionary-menu` opens `Edit`, `Copy`, and `Delete` on a right click.
- `dictionary-sections` creates and renames sections inline, deletes a section with its words, and restores it at its original index with Undo.
- `dictionary-notice` explains that no cleanup model is selected and links to Cleanup.

## How to get to it (user POV)

- Choose Dictionary in the sidebar.
- Choose `Choose model` in the notice to leave for Cleanup.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, `$C doctor`, and `$C configure-models --roles Transcription`. This opens the shell while leaving the cleanup notice available.

- **Open.** Run `$C click --role link --name Dictionary`. `$C wait --text "Teach OpenYap your words"` passes and `$C wait --text "Words are fixed during cleanup. No cleanup model is selected."` passes.
- **Board resizing.** In a separate `$C launch --instance dictionary-size`, run `$C doctor --instance dictionary-size`, `$C configure-models --instance dictionary-size`, and `$C click --role link --name Dictionary --instance dictionary-size`. Run `$C resize --width 1200 --height 860 --instance dictionary-size`, then `$C shell --instance dictionary-size` to wait for page motion. `$C rect --css '.shell-page:not([hidden]), .shell-page:not([hidden]) main > div' --instance dictionary-size` reports client heights 770 and 742. Repeat at 800×540; the heights are 450 and 422. The board is 28 px shorter than the scroller, with a 240 px minimum. Visit History, Analytics, Speech to text, Cleanup, API keys, and Settings with `$C click --role link --name "<page>" --instance dictionary-size`; `$C shell --instance dictionary-size` and `$C rect --css '.shell-page:not([hidden])' --instance dictionary-size` show a 450 px scroller on every page. Capture the pages, then return to Dictionary for the long-name check below.
- **Long section names.** At 800×540, create `Personal projects and development notes` in the size instance. Select it in Add to section and add OpenYap. The picker label truncates before the chevron. The section heading, chip, and footer remain visible. Capture `dictionary/minimum-window.png` and check `$C settings --instance dictionary-size` before `$C stop --instance dictionary-size`.
- **Add.** Run `$C fill --role textbox --name "Add or find a word" --value " OpenYap "`, `$C press --key Enter`, and `$C wait --role option --name OpenYap`. `$C wait --role textbox --name "Add or find a word" --value-is ""` passes and `$C settings` shows `dictionary` as `[{"id":"general","name":"General","words":["OpenYap"]}]`.
- **Edit focus and selection.** Open Edit on OpenYap from its menu and wait for `$C wait --role textbox --name "Edit OpenYap"` after the menu closes. Without clicking the field, press KeyZ and wait for value `z`, then press KeyO and wait for value `zo`. Use `$C wait --role textbox --name "Edit OpenYap" --value-is <value>` after each key. Capture the editor, then press Escape. The original word stays.
- **Duplicate.** Fill the field with `openyap`. `$C text --css "#dictionary-hint"` returns `Already here as OpenYap`. Press Enter, then `$C wait --role alert --text-is "1 already there"`. `$C settings` still has one word in General.
- **List.** Fill `Zod, Vercel; Güines` and press Enter. `$C wait --role option --count 4` passes and `$C settings` lists the four words in `dictionary[0].words`, in the order added. `$C text --css '[data-sonner-toast]'` includes `Added 3 words`.
- **Find.** Fill `gui`. `$C text --css '[role=listbox] [role=option]'` lists `Güines` first. Press Escape; the field is empty.
- **Menu and edit.** Run `$C click --role option --name Zod --button right`, `$C click --role menuitem --name Edit --loose`, `$C fill --role textbox --name "Edit Zod" --value "Zod 4"`, and `$C press --key Enter`. `$C wait --role option --name "Zod 4"` passes and `$C settings` shows `Zod 4`.
- **Copy.** Run `$C click --role option --name "Zod 4" --button right` and `$C click --role menuitem --name Copy`. A toast reads `Copied Zod 4` and `$C clipboard --equals "Zod 4"` is `true`.
- **Delete and undo.** Run `$C click --role option --name Vercel --button right` and `$C click --role menuitem --name Delete --loose`. `$C wait --role option --name Vercel --count 0` passes and the toast reads `Deleted Vercel`. Run `$C click --role button --name Undo`. `$C wait --role option --name Vercel` passes and `$C settings` lists it again.
- **Keyboard.** Click the field, press ArrowDown to focus the first chip, and press Delete. `$C wait --role option --count 3` passes. Run `$C hover --role option --name Vercel` and `$C click --role button --name "Remove Vercel"`, and `$C wait --role option --count 2` passes.
- **Persist.** Run `$C reload`, `$C wait --role option --name OpenYap`, `$C screenshot --path dictionary/saved.png`, and `$C snapshot --path dictionary/saved.aria.txt`.
- **Empty.** Click a remaining chip, press `Meta+a`, then Delete. `$C wait --text "Teach OpenYap your words"` passes and `$C settings` shows `dictionary` as `[{"id":"general","name":"General","words":[]}]`.
- **Create a section.** From the empty state, run `$C click --role button --name "New section"`, `$C fill --role textbox --name "Section name" --value "Work"`, and `$C press --key Enter`. `$C wait --role group --name Work` passes and the group reads `No words yet`. `$C settings` has General first and Work second with no words. Capture `$C screenshot --path dictionary/section-created.png`.
- **Validate and cancel.** Click New section, fill ` general `, and press Enter. `$C wait --text "A section with that name already exists"` passes. Escape cancels. Click New section and press Enter without a name; it cancels. Create `Personal projects` the same way, as a third section.
- **Rename a section.** Run `$C click --role button --name "Actions for Work"`, `$C click --role menuitem --name Rename`, and `$C wait --role textbox --name "Rename Work"`. Without clicking the field, press KeyT then KeyE; `$C wait --role textbox --name "Rename Work" --value-is te` passes. Fill Team and press Enter. `$C settings` retains its id and array index. General has no actions button. Capture `$C screenshot --path dictionary/section-renamed.png`.
- **Choose a section.** Run `$C click --role combobox --name "Add to section"`, `$C click --role option --name Team`, `$C fill --role textbox --name "Add or find a word" --value "API Token, Cursor, CMG, Project Nimbus"`, and `$C press --key Enter`. Team contains four chips and its header count is 4. `$C settings` has those words only in Team. Capture `$C screenshot --path dictionary/section-words.png`.
- **Global duplicates and ordering.** Choose General in the picker. Fill cmg and check `$C text --css '#dictionary-hint'` reads `Already here as CMG`. Enter shows `1 already there`. Fill `OpenYap, Zod, Vercel, Güines` and press Enter. The footer reads 8 words. Run `$C click --role button --name "A to Z"`, then `$C click --role button --name Newest`. Words sort within each section; section order stays General, Team, Personal projects.
- **Cross-section selection.** Click OpenYap, the last General chip in Newest order, then press `Shift+ArrowRight`. The footer reads `2 selected`, spanning OpenYap and Project Nimbus. Press `Meta+c`; the clipboard holds the two names separated by a newline. Delete removes both. Click the Undo in the Deleted 2 words toast; both return to their sections and original stored insertion positions. Click Clear selection if visible. Cmd-click chips in two sections with `$C keydown --key Meta`, `$C click --role option --name "<word>"`, and `$C keyup --key Meta`. Both select; Escape clears. Shift-click the first Team chip from the last General chip and check that the range crosses sections. ArrowDown and ArrowUp also cross section boundaries.
- **Delete with words and undo.** Open Actions for Team and choose Delete. `$C wait --role alertdialog --has-text "Delete Team and its 4 words?"` passes. Capture `$C screenshot --path dictionary/section-delete-confirm.png`. Cancel keeps the section. Reopen Delete and click Delete section. Team and its words disappear; `$C settings` has General then Personal projects. Capture `$C screenshot --path dictionary/section-deleted.png`. Click the Undo in the Deleted Team toast. Team returns between General and Personal projects with all four words in their original insertion order. Capture `$C screenshot --path dictionary/section-restored.png` and `$C snapshot --path dictionary/section-restored.aria.txt`.
- **Delete empty and undo.** Open Actions for Personal projects and choose Delete. It disappears without a dialog. Click the Undo in the Deleted Personal projects toast. `$C settings` shows it restored at index 2.
- **Section persistence.** Run `$C reload`, `$C wait --role group --name Team`, and `$C settings`. Sections and words survive. Capture `$C screenshot --path dictionary/sections-saved.png`.
- **Notice.** Run `$C click --role button --name "Choose model"`. `$C wait --role heading --name Cleanup` passes.

## Gotchas

- Menu item names carry their shortcut (`Edit ↵`, `Delete ⌫`), so name them with `--loose`.
- `Copy` writes the word to the system clipboard. Check it with `$C clipboard --equals`, and do not run it next to a dictation delivery.
- The `Remove <word>` button shows only while the chip is hovered or focused. Hover first.
- Duplicate matching ignores case. A word over 100 characters or a 1001st word is refused with a message in the same alert.
- Pasting a list with the system clipboard is not driven here. Fill the field with the same separators and press Enter. `src/renderer/app/dictionary/words.test.ts` covers parsing a pasted list, the 1000-word limit, sorting and rollback after a failed save, and `src/main/models/pipeline.test.ts` covers the words reaching the cleanup request. `$C requests` shows byte counts, not bodies.
- A word queued for a section whose creation fails is saved in General when the queue replays the edit.
- The field text survives sidebar navigation, but not `$C reload`. The order choice is kept in the page's local storage.

# Dictionary

Dictionary is a board of word chips with one field to add, paste, and find words. Every change saves at once for the cleanup model, a rejected save restores the previous list, and a delete offers Undo.

## Sub-features

- `dictionary-add` adds a trimmed word, or a list split on commas, semicolons, tabs, and new lines, with Enter.
- `dictionary-duplicate` refuses a word that matches an entry ignoring case, with an alert.
- `dictionary-find` filters the board while typing and moves matches first.
- `dictionary-edit` renames a word from its menu, with Enter on a focused chip, or by double click.
- `dictionary-remove` deletes a word with the Delete key, the chip's menu, or its `Remove <word>` button, and `Undo` brings it back.
- `dictionary-menu` opens `Edit`, `Copy`, and `Delete` on a right click.
- `dictionary-notice` explains that no cleanup model is selected and links to Cleanup.

## How to get to it (user POV)

- Choose Dictionary in the sidebar.
- Choose `Choose model` in the notice to leave for Cleanup.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`. No models are needed.

- **Open.** Run `$C click --role link --name Dictionary`. `$C wait --text "Teach OpenYap your words"` passes and `$C wait --text "Words are fixed during cleanup. No cleanup model is selected."` passes.
- **Add.** Run `$C fill --role textbox --name "Add or find a word" --value " OpenYap "`, `$C press --key Enter`, and `$C wait --role option --name OpenYap`. `$C wait --role textbox --name "Add or find a word" --value-is ""` passes and `$C settings` shows `dictionary` as `["OpenYap"]`.
- **Edit focus and selection.** Open Edit on OpenYap from its menu and wait for `$C wait --role textbox --name "Edit OpenYap"` after the menu closes. Without clicking the field, press KeyZ and wait for value `z`, then press KeyO and wait for value `zo`. Use `$C wait --role textbox --name "Edit OpenYap" --value-is <value>` after each key. Capture the editor, then press Escape. The original word stays.
- **Duplicate.** Fill the field with `openyap`. `$C text --css "#dictionary-hint"` returns `Already here as OpenYap`. Press Enter, then `$C wait --role alert --text-is "1 already there"`. `$C settings` still has one entry.
- **List.** Fill `Zod, Vercel; Güines` and press Enter. `$C wait --role option --count 4` passes and `$C settings` lists the four words, in the order added. `$C text --css '[data-sonner-toast]'` includes `Added 3 words`.
- **Find.** Fill `gui`. `$C text --css '[role=listbox] [role=option]'` lists `Güines` first. Press Escape; the field is empty.
- **Menu and edit.** Run `$C click --role option --name Zod --button right`, `$C click --role menuitem --name Edit --loose`, `$C fill --role textbox --name "Edit Zod" --value "Zod 4"`, and `$C press --key Enter`. `$C wait --role option --name "Zod 4"` passes and `$C settings` shows `Zod 4`.
- **Copy.** Run `$C click --role option --name "Zod 4" --button right` and `$C click --role menuitem --name Copy`. A toast reads `Copied Zod 4` and `$C clipboard --equals "Zod 4"` is `true`.
- **Delete and undo.** Run `$C click --role option --name Vercel --button right` and `$C click --role menuitem --name Delete --loose`. `$C wait --role option --name Vercel --count 0` passes and the toast reads `Deleted Vercel`. Run `$C click --role button --name Undo`. `$C wait --role option --name Vercel` passes and `$C settings` lists it again.
- **Keyboard.** Click the field, press ArrowDown to focus the first chip, and press Delete. `$C wait --role option --count 3` passes. Run `$C hover --role option --name Vercel` and `$C click --role button --name "Remove Vercel"``, and `$C wait --role option --count 2` passes.
- **Persist.** Run `$C reload`, `$C wait --role option --name OpenYap`, `$C screenshot --path dictionary/saved.png`, and `$C snapshot --path dictionary/saved.aria.txt`.
- **Empty.** Delete the last word from its menu. `$C wait --text "Teach OpenYap your words"` passes and `$C settings` shows `dictionary` as `[]`.
- **Notice.** Run `$C click --role button --name "Choose model"`. `$C wait --role heading --name Cleanup` passes.

## Gotchas

- Proven through `control-openyap` on commit `2677182`: every bullet above.
- Menu item names carry their shortcut (`Edit ↵`, `Delete ⌫`), so name them with `--loose`.
- `Copy` writes the word to the system clipboard. Check it with `$C clipboard --equals`, and do not run it next to a dictation delivery.
- The `Remove <word>` button shows only while the chip is hovered or focused. Hover first.
- Duplicate matching ignores case. A word over 100 characters or a 1001st word is refused with a message in the same alert.
- Pasting a list with the system clipboard is not driven here. Fill the field with the same separators and press Enter. `src/renderer/app/dictionary/words.test.ts` covers parsing a pasted list, the 1000-word limit, sorting and rollback after a failed save, and `src/main/pipeline.test.ts` covers the words reaching the cleanup request. `$C requests` shows byte counts, not bodies.
- The field text survives sidebar navigation, but not `$C reload`. The order choice is kept in the page's local storage.

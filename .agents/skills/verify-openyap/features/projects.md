# Projects

Projects matches an app's window title against ordered templates to record a project name with each delivery. Each rule saves as soon as it is valid.

## Sub-features

- `projects-edit` adds, edits, and deletes rules. A valid edit saves at once, shows `Saved`, and a deleted rule offers `Undo`.
- `projects-validate` requires an app and exactly one {project} capture per pattern, and keeps an invalid draft out of storage.
- `projects-try` shows the project a pasted window title gives, or `No match`.
- `projects-apps` suggests apps seen in delivery history in the `App` picker.
- `projects-order` reorders the rules of one app with the grip, by keyboard or drag.

## How to get to it (user POV)

- Choose Settings in the sidebar and find the Projects section above About.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`. For `projects-apps`, also `$C configure-models` and one delivered dictation (see [dictation.md](./dictation.md)).

- **Add.** Run `$C click --role link --name Settings` and `$C click --section Projects --role button --name "Add rule"`. `$C wait --group "Project rule 1" --label "Window title pattern"` passes: the new rule opens.
- **Validate the app.** Run `$C fill --group "Project rule 1" --label "Window title pattern" --value "{project}"`. `$C wait --group "Project rule 1" --role alert --text-is "Enter a bundle ID"` passes and `$C settings` still has no rule.
- **Pick the app.** Run `$C click --group "Project rule 1" --role button --name "App: none"`, `$C fill --role combobox --name "App or bundle ID" --value com.example.editor`, and `$C click --role option --name "Use com.example.editor"`.
- **Validate the pattern.** Run `$C fill --group "Project rule 1" --label "Window title pattern" --value "missing capture"`. `$C wait --group "Project rule 1" --role alert --text-is "Include {project} exactly once"` passes, and `$C settings` still shows the saved pattern `{project}`: the rule saved when the app was picked.
- **Save.** Run `$C fill --group "Project rule 1" --label "Window title pattern" --value "* — {project} — Editor"`. `$C wait --group "Project rule 1" --role alert --count 0` passes. `$C settings` shows `projectRules` with that one `bundleId` and `pattern`.
- **Try a title.** Run `$C fill --group "Project rule 1" --label "Try a window title" --value "file.ts — OpenYap — Editor"` and `$C wait --text "Project OpenYap"`. Fill `unrelated title`, then `$C wait --text "No match"` passes.
- **Keep a draft.** Run `$C fill --group "Project rule 1" --label "Window title pattern" --value "invalid draft"`, `$C click --role link --name Cleanup`, and `$C click --role link --name Settings`. `$C wait --group "Project rule 1" --label "Window title pattern" --value-is "invalid draft"` passes, and `$C settings` keeps the old pattern. Capture `$C screenshot --path projects/rules.png --full-page` and `$C snapshot --section Projects --path projects/rules.aria.txt`.
- **Done.** Run `$C click --group "Project rule 1" --role button --name Done` and `$C wait --group "Project rule 1" --role button --name Done --count 0`. The rule closes and shows its saved pattern; the draft is gone.
- **Edit and reload.** Run `$C click --section Projects --role button --name com.example.editor --loose` and fill the pattern with `{project} - Editor`. `$C settings` shows it. Run `$C reload`, open the rule again, and `$C wait --group "Project rule 1" --label "Window title pattern" --value-is "{project} - Editor"` passes.
- **Delete and undo.** Run `$C click --group "Project rule 1" --role button --name "Delete rule"`. `$C settings` shows `projectRules` as `[]`. Run `$C click --role button --name Undo`; the rule is back in `$C settings`.
- **Suggestions.** After a delivered dictation, add a rule and run `$C click --section Projects --role button --name "App: none"`. `$C wait --role option --name "Clipboard test" --loose` passes: the apps seen in history are listed with their bundle ID `test.clipboard`. Run `$C press --key Escape`, then `Delete rule` on the empty rule.

- **Saved feedback.** After choosing the app for a valid new rule, run `$C wait --group "Project rule 1" --text Saved`, capture a screenshot and the Projects snapshot, then `$C wait --group "Project rule 1" --text Saved --count 0`. Capture again and read `$C settings` to confirm the rule. Each rule's feedback follows its own successful save.

## Gotchas

- `projects-order` is not driven.
- Alerts carry no rule number: `Enter a bundle ID` and `Include {project} exactly once`. A rule that is not valid never reaches `settings.json`, so a failed edit leaves the old value stored.
- `Delete rule` and `Done` are disabled while a save is pending. Wait for the `Saved` status first.
- The `App: none` picker and its options open in a popup outside the section. Do not scope those commands with `--section`.
- A name filter on the row button needs `--loose`: its name is the app followed by the pattern. The row button is named by the bundle ID until the app appears in history.
- Suggestions load when the picker opens. In this instance the only delivery target is `test.clipboard` (`Clipboard test`).
- {project} captures a trimmed project name; * matches any text. Other characters are literal, and the pattern covers the entire title.
- The grip `Reorder rule <n>. Use Up and Down arrows` shows only when two rules share an app. Order matters only inside one app. No automated test covers the keyboard and drag reorder.
- User rules are tried in order before built-in app rules. Clipboard-only delivery does not capture real app titles, so it cannot prove matching in a user's app.

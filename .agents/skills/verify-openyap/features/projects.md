# Projects

Projects matches an app's window title against ordered templates to record a project name with each delivery.

## Sub-features

- `projects-edit` adds, edits, and removes rules as drafts. Nothing is stored until `Save projects`.
- `projects-validate` requires a bundle ID and exactly one {project} capture per pattern.
- `projects-apps` suggests bundle IDs seen in delivery history.

## How to get to it (user POV)

- Choose Settings in the sidebar and find the Projects card.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`. For `projects-apps`, also `$C configure-models` and one delivered dictation (see [dictation.md](./dictation.md)).

- **Add.** Run `$C click --role link --name Settings` and `$C click --card Projects --role button --name "Add rule"`. `$C wait --card Projects --role status --text-is "Unsaved changes"` passes.
- **Validate the bundle ID.** Run `$C click --card Projects --role button --name "Save projects"`. `$C wait --card Projects --role alert --text-is "Rule 1: Enter a bundle ID"` passes.
- **Save.** Run `$C fill --group "Project rule 1" --label "Bundle ID" --value com.example.editor`, `$C fill --group "Project rule 1" --label "Window title pattern" --value "* — {project} — Editor"`, `$C click --card Projects --role button --name "Save projects"`, and `$C wait --card Projects --role status --text-is Saved`. `$C settings` shows `projectRules` with that one `bundleId` and `pattern`.
- **Validate the pattern.** Run `$C fill --group "Project rule 1" --label "Window title pattern" --value "missing capture"` and click `Save projects` again. `$C wait --card Projects --role alert --text-is "Rule 1: Include {project} exactly once"` passes, and `$C settings` still shows the old pattern.
- **Proof.** While the rule and the alert are visible, capture `$C screenshot --path projects/rules.png --full-page` and `$C snapshot --card Projects --path projects/rules.aria.txt`.
- **Remove.** Run `$C click --card Projects --role button --name "Remove project rule 1"`, click `Save projects`, and wait for `Saved`. `$C settings` shows `projectRules` as `[]`.
- **Suggestions.** After a delivered dictation, add a rule and run `$C click --card Projects --group "Project rule 1" --label "Bundle ID"`. `$C wait --card Projects --css "datalist option" --count 1` passes, and `$C attr --card Projects --css "datalist option" --attr value` returns `test.clipboard`. Remove the draft rule afterward.

## Gotchas

- Every alert starts with `Rule <n>: `. `--text-is` needs the full text.
- A successful save clears the alert. Capture validation proof before the next save.
- Suggestions load only when a `Bundle ID` field gets focus. In this instance the only delivery target is `test.clipboard` (`Clipboard test`).
- {project} captures a trimmed project name; * matches any text. Other characters are literal, and the pattern covers the entire title.
- User rules are tried in order before built-in app rules. Clipboard-only delivery does not capture real app titles, so it cannot prove matching in a user's app.

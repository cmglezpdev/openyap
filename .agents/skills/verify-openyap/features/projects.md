# Projects

Projects matches an app's window title against ordered templates to record a project name with each delivery.

## Sub-features

- `projects-edit` adds, edits, and removes rules as drafts.
- `projects-validate` requires one {project} capture per pattern.
- `projects-apps` suggests bundle IDs seen in delivery history.

## How to get to it (user POV)

- Choose Settings and find the Projects card.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`.

- **Add.** Choose Settings. Run `$C click --card Projects --role button --name "Add rule"`, `$C fill --group "Project rule 1" --label "Bundle ID" --value com.example.editor`, and `$C fill --group "Project rule 1" --label "Window title pattern" --value "* — {project} — Editor"`.
- **Save.** Run `$C click --card Projects --role button --name "Save projects"`, `$C wait --card Projects --role status --text-is Saved`, and `$C settings`.
- **Validate.** Change the pattern to `missing capture`, click Save projects, and `$C wait --card Projects --role alert --text-is "Include {project} exactly once"`. The invalid pattern is not saved.
- **Remove.** Run `$C click --card Projects --role button --name "Remove project rule 1"`, then Save projects and check `$C settings`.
- **Proof.** Capture `$C screenshot --path projects/rules.png` and `$C snapshot --card Projects --path projects/rules.aria.txt` with the rule and validation message visible.

## Gotchas

- {project} captures a trimmed project name; * matches any text. Other characters are literal, and the pattern covers the entire title.
- User rules are tried in order before built-in app rules. Clipboard-only delivery does not capture real app titles, so it cannot prove matching in a user's app.

# Prompt

Prompt edits the cleanup instructions, preserves drafts across navigation, and saves only when requested.

## Sub-features

- `prompt-edit` marks an edited prompt as Unsaved changes.
- `prompt-save` saves trimmed nonempty text.
- `prompt-reset` replaces the draft with the shared default, ready to save.

## How to get to it (user POV)

- Choose Prompt in the sidebar.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`.

- **Edit.** Run `$C click --role link --name Prompt`, `$C fill --label "Cleanup prompt" --value "Use short sentences."`, and `$C wait --role status --text-is "Unsaved changes"`.
- **Keep draft.** Choose History, then Prompt. Run `$C wait --label "Cleanup prompt" --value-is "Use short sentences."`.
- **Save.** Run `$C click --role button --name Save`, `$C wait --role status --text-is Saved`, `$C settings`, and `$C reload`. Check the same textarea value.
- **Reset.** Run `$C click --role button --name "Reset to default"`. Unsaved changes appears; save to keep the default.
- **Proof.** Capture `$C screenshot --path prompt/draft.png` and `$C snapshot --path prompt/draft.aria.txt` before Save and a second pair after Save.

## Gotchas

- Reset changes the draft. It still needs Save.
- Empty or whitespace-only prompts cannot be saved. Closing the main window hides it and preserves drafts; quitting does not.

# Prompt

Prompt edits the cleanup instructions, preserves drafts across navigation, and saves only when requested.

## Sub-features

- `prompt-edit` marks an edited prompt as Unsaved changes.
- `prompt-save` saves trimmed nonempty text. Save is disabled while the draft is blank or equals the saved text.
- `prompt-reset` replaces the draft with the shared default, ready to save. Reset is disabled while the draft already is the default.

## How to get to it (user POV)

- Choose Prompt in the sidebar.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`.

- **Edit.** Run `$C click --role link --name Prompt`, `$C fill --label "Cleanup prompt" --value "  Use short sentences.  "`, and `$C wait --role status --text-is "Unsaved changes"`.
- **Keep draft.** Run `$C click --role link --name History`, then `$C click --role link --name Prompt`. `$C wait --label "Cleanup prompt" --value-is "  Use short sentences.  "` passes.
- **Save.** Run `$C click --role button --name Save` and `$C wait --role status --text-is Saved`. `$C wait --label "Cleanup prompt" --value-is "Use short sentences."` passes and `$C settings` shows `cleanupPrompt` as `Use short sentences.`, both trimmed. Run `$C reload` and the same `wait` passes.
- **Reset.** Run `$C click --role button --name "Reset to default"`. Unsaved changes appears and `$C settings` still shows the saved prompt. Click `Save`; `cleanupPrompt` is the default again.
- **Proof.** Capture `$C screenshot --path prompt/draft.png` and `$C snapshot --path prompt/draft.aria.txt` before Save and a second pair after Save.

## Gotchas

- Proven through `control-openyap` on commit `eecb84a`: every bullet above, and a draft surviving `$C close-window` then `$C activate`.
- Reset changes the draft. It still needs Save.
- On a first launch the saved prompt is the default, so `Reset to default` is disabled and a click on it times out. Run Reset after a saved change, as above.
- Empty or whitespace-only prompts cannot be saved. Closing the main window hides it and preserves drafts; quitting does not.

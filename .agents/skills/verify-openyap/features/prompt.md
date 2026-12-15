# Prompt and test

The Prompt and test tab of Cleanup edits the cleanup instructions, keeps drafts across navigation, saves only when requested, and runs the prompt of the editor on a text or on a dictation.

## Sub-features

- `prompt-edit` marks an edited prompt as Unsaved.
- `prompt-save` saves trimmed nonempty text. Save is disabled while the draft is blank or equals the saved text.
- `prompt-reset` replaces the draft with the shared default, ready to save. Reset is disabled while the draft already is the default.
- `prompt-discard` goes back to the saved prompt and offers Undo.
- `prompt-test` runs the unsaved prompt with the saved model and dictionary, and shows the changes, the time, the tokens and the cost. It records no usage.
- `prompt-runs` keeps the last five runs, to compare them and to take their prompt back.
- `prompt-dictate` records in the window, transcribes with the speech model and fills the text. Nothing is pasted or kept.

## How to get to it (user POV)

- Choose Cleanup in the sidebar, then the tab Prompt and test.

## Driving it with control-openyap

Preconditions: Build, `$C launch --raw-text "dictated into the box" --final-text "Dictated into the box."`, `$C doctor`, and `$C configure-models`.

- **Edit.** Run `$C click --role link --name Cleanup`, `$C click --role tab --name "Prompt and test"`, `$C fill --label "Cleanup prompt" --value "  Use short sentences.  "`, and `$C wait --role status --name "Prompt state" --text-is Unsaved`.
- **Test the draft.** Run `$C click --role button --name Run`. `$C wait --role region --name Result --has-text "10 in · 3 out"` passes and `$C requests` ends with a `POST /chat/completions`.
- **Keep draft.** Run `$C click --role link --name History`, then `$C click --role link --name Cleanup`. `$C wait --label "Cleanup prompt" --value-is "  Use short sentences.  "` passes.
- **Close keeps the draft.** Run `$C close-window` and `$C windows`: the `OpenYap` window has `visible: false`. Run `$C activate`. `$C wait --label "Cleanup prompt" --value-is "  Use short sentences.  "` passes.
- **Save.** Run `$C click --role button --name Save` and `$C wait --role status --name "Prompt state" --text-is Saved`. `$C wait --label "Cleanup prompt" --value-is "Use short sentences."` passes and `$C settings` shows `cleanupPrompt` as `Use short sentences.`, both trimmed.
- **Compare runs.** `$C wait --role region --name Result --has-text "The prompt changed after this run"` passes, because the saved prompt lost its spaces. Run `$C click --role button --name "Run again"`. `$C wait --css '[aria-label="Last runs"] [role=radio]' --count 2` passes.
- **Dictate.** Run `$C click --role button --name Dictate`, `$C wait --role button --name Stop --loose --has-text "0:01"`, and `$C click --role button --name Stop --loose`. `$C wait --label "Text to clean" --value-is "dictated into the box"` passes.
- **Reset.** Run `$C click --role button --name "Reset to default"`. Unsaved appears and `$C settings` still shows the saved prompt. Click `Save`; `cleanupPrompt` is the default again.
- **Proof.** Capture `$C screenshot --path prompt/draft.png` and `$C snapshot --path prompt/draft.aria.txt` before Save and a second pair after Dictate.

- **Completion scroll and copy feedback.** Run `$C stop`, then `$C launch --provider-delay 3000 --raw-text "dictated into the box" --final-text "Dictated into the box."`, `$C doctor`, and `$C configure-models`. Open Prompt and test. Resize to 1000 by 540, click Run, and wait for Result to have `aria-busy=true`. Run `$C scroll --dy -1000` while the pointer stays over Run, then capture the result below the viewport. Wait for Result to contain `10 in · 3 out`, then run `$C wait --role region --name Result --in-viewport`. Read `$C rect --role region --name Result` twice, and capture the result in view once both reads match. Click Copy the result; wait for the button Copied, capture it, then wait for Copy the result to return and capture again.

## Gotchas

- Reset changes the draft. It still needs Save.
- On a first launch the saved prompt is the default, so `Reset to default` is disabled and a click on it times out. Run Reset after a saved change, as above.
- Empty or whitespace-only prompts cannot be saved. Closing the main window with an unsaved draft hides it and keeps the draft. With no draft, closing destroys the window. Quitting closes it either way.
- Leaving the page, hiding the window, Escape and the cancel button drop a recording without a request.

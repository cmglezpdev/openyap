# Prompt and test

- `Reset to default` changes only the draft, and is disabled while the draft is the default. It still needs `Save`.
- Closing the main window with an unsaved draft hides it. Without one, closing destroys it. `$C reload` also hangs on an unsaved draft: save or discard it first.
- `Dictate` here records in the main window and fills the text. It pastes and keeps nothing, and leaving the page drops the recording without a request.
- A test run records no usage. The fake provider always answers `10 in · 3 out`.
- To see a run in progress, launch with `--provider-delay 3000` and wait for the Result region with `aria-busy=true`.

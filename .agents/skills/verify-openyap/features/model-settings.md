# Model settings

Model settings let a user choose a provider, base URL, API key, and model for Transcription and for Cleanup, save them, and clear them. Saving a Transcription model enables the pill.

## Sub-features

- `models-key-add` stores a new API key and shows it as `••••` plus its last four characters.
- `models-list` loads the provider's model IDs as suggestions for the Model field.
- `models-save` saves a role's configuration and shows `Saved`.
- `models-clear` removes a role's configuration and shows `Cleared`.
- `models-url-validation` rejects a base URL without a scheme and disables Save.
- `models-key-reuse` selects an already stored key in the other card.
- `models-key-encrypted` keeps the key bytes out of every file in the app's data directory.

## How to get to it (user POV)

- Choose Settings in the sidebar. The page shows the `Transcription`, `Cleanup`, and `Hotkeys` cards once Accessibility is granted.
- Click the disabled pill. The Settings window comes forward.
- Click the Dock icon after closing the window. The main window reappears on its last page.

## Driving it with control-openyap

Preconditions:

- `$C launch` and `$C doctor` reports `ok: true` with `configured: false`.
- Take `providerUrl` from the `launch` or `doctor` output. Below it is `$URL`.

- **Choose provider.** Pick OpenAI-compatible. Run `$C select --card Transcription --label Provider --value openai-compatible`. The `Base URL` field appears.
- **Enter base URL.** Run `$C fill --card Transcription --label "Base URL" --value "$URL"`. `$C attr --card Transcription --label "Base URL" --attr aria-invalid` returns `false`.
- **Add key.** Type a key and store it. Run `$C fill --card Transcription --label "New API key" --value "verify-fixture-key-4321"` and `$C click --card Transcription --role button --name "Add key"`. `$C wait --card Transcription --label "New API key" --value-is ""` passes and `Stored key` shows `••••4321`.
- **Load models.** Run `$C click --card Transcription --role button --name "Load models"`, then `$C wait --card Transcription --css "datalist option" --count 2`. `$C requests` shows a `GET /models` with authorization `…4321`.
- **Save.** Run `$C fill --card Transcription --label Model --value whisper-1`, `$C click --card Transcription --role button --name Save`, and `$C wait --card Transcription --role status --text-is Saved`. `$C wait --window pill --css .capsule --attr-is data-configured=true` passes.
- **Reuse key in Cleanup.** Run `$C select --card Cleanup --label Provider --value openai-compatible`, `$C fill --card Cleanup --label "Base URL" --value "$URL"`, and `$C select --card Cleanup --label "Stored key" --option-label "••••4321"`. Load models, fill `Model` with `cleanup-model`, click `Save`, and wait for `Saved` as above with `--card Cleanup`.
- **Confirm persistence.** Run `$C settings`. `models.transcription` and `models.cleanup` hold the provider, base URL, model, and a key reference. Run `$C reload`, then `$C wait --card Transcription --label Model --value-is whisper-1`.
- **Key stays encrypted.** Run `$C grep-data --text verify-fixture-key-4321`. `matches` is empty. `$C files` lists `secrets.json`.
- **Reject a bad URL.** Run `$C fill --card Transcription --label "Base URL" --value "localhost:11434/v1"`. `$C wait --card Transcription --role status --has-text "Enter a full URL starting with https://"` passes, `$C wait --card Transcription --role button --name Save --disabled` passes, and `Stored key` resets to empty.
- **Clear.** Run `$C reload`, `$C click --card Cleanup --role button --name Clear`, and `$C wait --card Cleanup --role status --text-is Cleared`. The `Clear` button is gone from the Cleanup card and `$C settings` shows `models.cleanup` as `null`.
- **Proof.** Run `$C screenshot --path model-settings/saved.png --full-page` after the saves and `$C snapshot --card Transcription --path model-settings/transcription.aria.txt`.

## Gotchas

- Proven through `control-openyap` on commit `9049e55`: the choose, key, load, and save steps (through `configure-models`), the `datalist` count, the saved screenshot, Key stays encrypted, and Reject a bad URL. Reuse key in Cleanup ran inside `configure-models`. Confirm persistence after `reload` and Clear follow `tests/e2e/settings.spec.ts` and have not been run through this driver.
- Editing `Provider` or `Base URL` clears the selected `Stored key`. Select the key again after any source edit, or `Load models` and `Save` stay disabled.
- `Add key` is disabled until the key has at least 5 characters.
- The `datalist` options are never visible. Wait on `--count 2` alone. Adding `--state` to a wait that matches several elements fails.
- The `Gateway` provider has no `Base URL` field and calls the real Vercel AI Gateway. Do not save a Gateway model in this instance without a real key from the user.
- Keys go to the real macOS Keychain entry Electron uses for this app. No prompt has appeared in unattended runs. If one does, stop and tell the user.
- `$C configure-models` performs the choose, key, load, and save steps in one command. It is a precondition shortcut for other features and does not replace this recipe when Settings is under test.
- Each card has several `status` lines when a URL error and a save message are both present. Use `--has-text` or `--text-is` so the wait names the one you mean.

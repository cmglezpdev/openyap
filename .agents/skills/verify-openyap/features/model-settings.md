# Models and API keys

Speech to text and Cleanup each show the model in use, its key, and a list of the models of that key. Choosing a model saves it at once. API keys names, renames, replaces and deletes keys. Saving a Speech to text model enables the pill. Turning Cleanup off leaves it enabled.

## Sub-features

- `models-key-add` stores a named key for a server, in place or in API keys, and shows it as `••••` plus its last four characters.
- `models-key-openrouter` adds an OpenRouter key without a base URL. OpenRouter checks the key, and refuses one it does not know.
- `models-list` lists the models of the key, with search, sort and lab filters. It loads once per server and key.
- `models-choose` saves the chosen row and offers Undo.
- `models-typed` uses a typed id that the list does not have.
- `models-remove` removes the model of a role and offers Undo.
- `models-url-validation` refuses a base URL without a scheme.
- `models-key-reuse` starts Cleanup with the key that Speech to text uses.
- `models-key-manage` renames, replaces and deletes a key, and Undo restores a deleted key with its models.
- `models-key-encrypted` keeps the key bytes out of every file in the app's data directory.

## How to get to it (user POV)

- Choose Speech to text, Cleanup or API keys in the sidebar. A first launch opens the setup checklist.
- Click the disabled pill. The main window comes forward.
- Choose Manage keys in the key menu of a model page.

## Driving it with control-openyap

Preconditions:

- `$C launch` and `$C doctor` reports `ok: true` with `configured: false`.
- Take `providerUrl` from the `launch` or `doctor` output. Below it is `$URL`.

- **Guided start.** Run `$C click --role tab --name "Your own key"`, `$C click --role button --name "Set up OpenYap"`, and `$C click --role button --name "API key Required"`. Run `$C click --role button --name "OpenAI-compatible"`.
- **Reject a bad URL.** Run `$C fill --label Name --value Fixture`, `$C fill --label "API key" --value "verify-fixture-key-4321"`, `$C fill --label "Base URL" --value "localhost:11434/v1"` and `$C click --role button --name "Add key"`. `$C wait --role alert --has-text "Enter a full URL starting with https://"` passes.
- **Add key.** Run `$C fill --label "Base URL" --value "$URL"` and `$C click --role button --name "Add key"`. Click Continue to enter Models. The key appears in the In use region. `$C requests` shows a `GET /models` with authorization `…4321`.
- **Choose a model.** Run `$C click --role radio --name "whisper-1, OpenAI, No price listed"`. `$C wait --window pill --css .capsule --attr-is data-configured=true` passes and the same radio has `aria-checked=true`. Click Continue, then Skip for now to open the workspace.
- **Reuse key in Cleanup.** Run `$C click --role link --name Cleanup`. `$C wait --text "OpenYap pastes the raw transcript until you choose one."` passes with the key already shown. Run `$C click --role radio --name "Cleanup, Other, No price listed"`.
- **Type an id.** Run `$C fill --css ".shell-page:not([hidden]) input[aria-label='Search models']" --value cleanup-x` and `$C click --role button --name "Use “cleanup-x” as the id"`. `$C settings` shows `models.cleanup.model` as `cleanup-x`. Run `$C click --css '[data-sonner-toast]:has-text("cleanup-x") button'`; it is `cleanup-model` again.
- **Turn off cleanup.** Run `$C click --role button --name "Turn off cleanup"`. `$C settings` shows `models.cleanup` as `null` and the pill still has `data-configured=true`.
- **Rename.** Run `$C click --role link --name "API keys"`, `$C click --role button --name "Actions for Fixture"`, `$C click --role menuitem --name Rename`, `$C fill --label "Key name" --value Renamed` and `$C press --key Enter`. `$C wait --role button --name "Actions for Renamed"` passes.
- **Replace.** Run `$C click --role button --name "Actions for Renamed"`, `$C click --role menuitem --name "Replace key…"`, `$C fill --label "New key" --value verify-new-9876`, and `$C click --role button --name Replace`. `$C wait --text "Renamed now ends in 9876"` passes, `$C requests` ends with a `GET /models` with authorization `…9876`, and `$C grep-data --text verify-new-9876` has no matches. The fake provider accepts every key, so the rejected-key path is not driven.
- **Delete and undo.** Run `$C click --role button --name "Actions for Renamed"`, `$C click --role menuitem --name Delete` and `$C click --role button --name Delete`. `$C wait --text "No API keys yet"` passes and `$C settings` shows both models as `null`. Run `$C click --css '[data-sonner-toast]:has-text("Renamed deleted") button'`. `$C settings` shows `whisper-1` again.
- **OpenRouter key.** Run `$C click --role link --name "API keys"`, `$C click --role button --name "Add key"` and `$C click --role button --name OpenRouter`. `$C wait --label "Base URL" --state hidden` passes. Run `$C fill --label Name --value Router`, `$C fill --label "API key" --value "verify-openrouter-0000"` and `$C click --css "[aria-label='New key'] button[type=submit]"`. `$C wait --role alert --has-text "rejected this API key"` passes and `$C wait --role button --name "Actions for Router" --state hidden` passes. This step reaches the real OpenRouter.
- **Key stays encrypted.** Run `$C grep-data --text verify-fixture-key-4321`. `matches` is empty. `$C files` lists `secrets.json`.
- **Proof.** Run `$C screenshot --path model-settings/keys.png` and, in Speech to text, `$C screenshot --path model-settings/speech.png` and `$C snapshot --role region --name "In use" --path model-settings/speech.aria.txt`.

- **Rename focus and selection.** Open Rename and wait for `$C wait --label "Key name"` before typing. Without clicking the field, run `$C press --key KeyR`, `$C wait --label "Key name" --value-is r`, `$C press --key KeyE`, and `$C wait --label "Key name" --value-is re`. The first key replaces the selected name; the second appends without reselecting. Capture a screenshot and snapshot, then press Escape to cancel.

## Gotchas

- Speech to text with no key, or with a gateway key, loads the public Vercel AI Gateway list over the network. The key itself is not sent.
- An OpenRouter key always goes to `https://openrouter.ai/api/v1`, so the fake provider cannot stand in for it. Its list is public and loads over the network: speech models in Speech to text, priced per minute or per token, and chat models in Cleanup. With a real key (driven 2026-12-06), Speech to text lists 33 models and Cleanup 464, and the Cleanup test bench runs a `:free` model and shows `free`. Audio needs at least $0.50 of OpenRouter balance, even for `:free` speech models, so a free account cannot dictate. Never `fill` a real key without scrubbing it from `actions.jsonl` afterward.
- A key of another server has no model at first. The saved model stays in use until you choose one of the new server, and the page says so.
- The fake provider names its second model `Cleanup`, so its radio is `Cleanup, Other, No price listed`.

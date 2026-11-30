# Dictionary

Dictionary saves words for the cleanup model immediately, rejects duplicates, and restores the previous list if saving fails.

## Sub-features

- `dictionary-add` adds a trimmed word with Add word or Enter.
- `dictionary-duplicate` refuses a word that matches an entry after trimming, with an alert.
- `dictionary-remove` removes a word and saves immediately.

## How to get to it (user POV)

- Choose Dictionary in the sidebar.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`. No models are needed.

- **Open.** Run `$C click --role link --name Dictionary`. `$C wait --text "Your dictionary is empty."` passes and `$C wait --role button --name "Add word" --disabled` passes while `Word` is blank.
- **Add.** Run `$C fill --label Word --value " OpenYap "`, `$C press --key Enter`, and `$C wait --role button --name "Remove OpenYap"`. `$C wait --label Word --value-is ""` passes and `$C settings` shows `dictionary` as `["OpenYap"]`.
- **Duplicate.** Fill Word with OpenYap again, click Add word, then `$C wait --role alert --text-is "This word is already in your dictionary"`. `$C settings` still has one entry.
- **Persist.** Run `$C reload`, `$C wait --role button --name "Remove OpenYap"`, `$C screenshot --path dictionary/saved.png`, and `$C snapshot --path dictionary/saved.aria.txt`.
- **Remove.** Run `$C click --role button --name "Remove OpenYap"`, `$C wait --text "Your dictionary is empty."`, and `$C settings`. `dictionary` is `[]`.

## Gotchas

- Proven through `control-openyap` on commit `eecb84a`: every bullet above, and the draft surviving a visit to History.
- Duplicate matching is case-sensitive.
- Dictionary affects cleanup requests; it is not sent to transcription. `$C requests` shows byte counts, not bodies, so this driver cannot show the words in a request. `tests/e2e/dictionary.spec.ts` covers it.
- The draft word survives sidebar navigation, but not `$C reload`. Saves disable mutations until the reply arrives.

# Dictionary

Dictionary saves words for the cleanup model immediately, rejects duplicates, and restores the previous list if saving fails.

## Sub-features

- `dictionary-add` adds a trimmed word with Add word or Enter.
- `dictionary-duplicate` refuses an exact duplicate with an alert.
- `dictionary-remove` removes a word and saves immediately.

## How to get to it (user POV)

- Choose Dictionary in the sidebar.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`.

- **Open.** Run `$C click --role link --name Dictionary`.
- **Add.** Run `$C fill --label Word --value OpenYap`, `$C press --key Enter`, and `$C wait --role button --name "Remove OpenYap"`. Check `$C settings`.
- **Duplicate.** Fill Word with OpenYap again, click Add word, then `$C wait --role alert --text-is "This word is already in your dictionary"`.
- **Persist.** Run `$C reload`, `$C wait --role button --name "Remove OpenYap"`, `$C screenshot --path dictionary/saved.png`, and `$C snapshot --path dictionary/saved.aria.txt`.
- **Remove.** Run `$C click --role button --name "Remove OpenYap"`, `$C wait --text "Your dictionary is empty."`, and `$C settings`.

## Gotchas

- Duplicate matching is case-sensitive.
- Dictionary affects cleanup requests; it is not sent to transcription.
- The draft word survives sidebar navigation. Saves disable mutations until the reply arrives.

# Recording sound and media

The Recording sound card lets a user pick the sound that plays when a recording starts and stops, preview it, and choose whether OpenYap pauses playing media while it records.

## Sub-features

- `sound-select` saves the chosen sound as soon as it is selected. The choices are `Felt` (default), `Felt duo`, `Thock`, `Pop`, `Tick`, `Chime`, and `Off`.
- `sound-preview` plays the start and stop sounds with `Play`. `Play` is disabled when the sound is `Off`.
- `sound-pause-media` saves the `Pause media while recording` checkbox as soon as it changes. It is on by default.

## How to get to it (user POV)

- Choose Settings in the sidebar and find the `Recording sound` card at the bottom of the page.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`.

- **Defaults.** Run `$C click --role link --name Settings` and `$C snapshot --card "Recording sound" --path sound/initial.aria.txt`. The snapshot shows `Felt` selected and the checkbox checked. `$C settings` shows `recordingSound` as `felt` and `pauseMedia` as `true`.
- **Select.** Run `$C select --card "Recording sound" --role combobox --option-label Chime` and `$C wait --card "Recording sound" --role combobox --value-is chime`. `$C settings` shows `recordingSound` as `chime`.
- **Preview.** Run `$C click --card "Recording sound" --role button --name Play`, then `$C wait --card "Recording sound" --role button --name Play --enabled`. `$C count --card "Recording sound" --role alert` returns `0`.
- **Pause media.** Run `$C click --card "Recording sound" --label "Pause media while recording"`. `$C settings` shows `pauseMedia` as `false`.
- **Persist.** Run `$C reload`, then `$C wait --card "Recording sound" --role combobox --value-is chime`. Capture `$C screenshot --path sound/saved.png --full-page` and a second snapshot, which shows the checkbox unchecked.
- **Off.** Run `$C select --card "Recording sound" --role combobox --value off`. `$C wait --card "Recording sound" --role button --name Play --disabled` passes.

## Gotchas

- Proven through `control-openyap` on commit `eecb84a`: every bullet above.
- This recipe proves the controls and what they save. It does not prove that a sound is heard or that media pauses: the driver cannot listen, and the clipboard-only platform never pauses media. `node scripts/live-media.mjs` covers real media, and only when the user asks.
- Nothing in this instance mutes audio. `Play`, and every recording while a sound is selected, can be heard on the user's Mac. Select `Off` before a long run of dictations.
- The card and its select share the name `Recording sound`. Use `--card "Recording sound" --role combobox` for the select.
- `$C attr ... --attr checked` returns `null` for the checkbox in both states. Read the checked state from `$C snapshot` or from `pauseMedia` in `$C settings`.

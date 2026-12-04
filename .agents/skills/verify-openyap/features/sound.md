# Recording sound and media

The Sound section lets a user pick the sound that plays when a recording starts and stops, preview it, and choose whether OpenYap pauses playing media while it records.

## Sub-features

- `sound-select` saves the chosen radio as soon as it is selected, then previews it. The choices are `Felt` (default), `Felt duo`, `Thock`, `Pop`, `Tick`, `Chime`, and `Off`.
- `sound-preview` plays the start and stop sounds with `Play <sound>`, which turns into `Stop <sound>` while it plays. `Off` has no `Play` button.
- `sound-pause-media` saves the `Pause media while recording` switch as soon as it changes. It is on by default.

## How to get to it (user POV)

- Choose Settings in the sidebar and find the `Sound` section between `Hotkeys` and `Projects`.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, and `$C doctor`.

- **Defaults.** Run `$C click --role link --name Settings` and `$C snapshot --section Sound --path sound/initial.aria.txt`. The snapshot shows radio `Felt` checked and the switch checked. `$C settings` reports `settings: null` until the first save, which means these defaults.
- **Select.** Run `$C click --section Sound --role radio --name Chime` and `$C wait --section Sound --role radio --name Chime --attr-is aria-checked=true`. `$C settings` shows `recordingSound` as `chime`.
- **Preview.** Run `$C click --section Sound --role button --name "Play Tick"`, The button reads `Stop Tick` while the cue plays, and `$C wait --section Sound --role button --name "Play Tick"` passes once it ends. `$C settings` still shows `chime`, and `$C count --role alert` returns `0`.
- **Wave motion.** Use a configured `$C launch --instance wave` and `$C doctor --instance wave`, then `$C configure-models --instance wave` and `$C click --role link --name Settings --instance wave`. Set `$C media --motion no-preference --instance wave`. Run `$C click --role button --name "Play Felt" --observe-css '[role="radio"][aria-label="Felt"] i:nth-child(-n+2)' --samples 60 --path sound/full-preview.json --instance wave`. The samples show `sound-wave` animations for start and then stop, each 350 ms, with delays 0 and 4 ms. Run the same click with 4 samples, then `$C click --role button --name "Stop Felt" --observe-css '[role="radio"][aria-label="Felt"] i:nth-child(-n+2)' --samples 20 --path sound/cancel.json --instance wave`; no animations remain. Repeat Play Felt with 4 samples and then Play Thock with `--observe-css '[role="radio"][aria-label="Thock"] i:nth-child(-n+2)' --samples 40 --path sound/change.json`; the new sound uses 250 ms and the Felt bars stop. `$C wait --role button --name "Play Thock" --instance wave` waits for completion. Set `$C media --motion reduce --instance wave` and repeat the full Felt preview; all animation arrays are empty. Capture the Sound section and `$C stop --instance wave`.
- **Pause media.** Run `$C click --section Sound --role switch --name "Pause media while recording"`. `$C wait --section Sound --role switch --name "Pause media while recording" --attr-is aria-checked=false` passes and `$C settings` shows `pauseMedia` as `false`.
- **Persist.** Run `$C reload`, then `$C wait --section Sound --role radio --name Chime --attr-is aria-checked=true`. Capture `$C screenshot --path sound/saved.png --full-page` and a second snapshot, which shows the switch unchecked.
- **Off.** Run `$C click --section Sound --role radio --name Off`. `$C wait --section Sound --role radio --name Off --attr-is aria-checked=true` passes, `$C settings` shows `off`, and `$C count --section Sound --role button --name "Play Off"` returns `0`.

## Gotchas

- Proven through `control-openyap` on commit `2677182`: every bullet above.
- This recipe proves the controls and what they save. It does not prove that a sound is heard or that media pauses: the driver cannot listen, and the clipboard-only platform never pauses media. `node scripts/live-media.mjs` covers real media, and only when the user asks.
- The instance launches with `--mute-audio`, so nothing is heard. Selecting a radio and `Play` still run the preview, which is why `Play Chime` shows `Stop Chime` for a moment.
- Clicking the already selected radio previews it again without saving.
- Read the switch with `--attr aria-checked`, or `pauseMedia` in `$C settings`. The saved state shows a `Saved` status beside the row for a moment.

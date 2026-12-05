# Anonymous usage sharing

Settings → About has a "Share anonymous usage" switch, on by default, and a "See what is sent" button. The button opens a dialog with the pending JSON batch: one daily `openyap_active` ping, followed by shared `openyap_usage` events per day, kind, provider and model. It contains no dictated text, target app or project. Turning sharing off keeps the install ID and stops sharing usage totals. The daily ping still sends with the same install ID, the version and the sharing state. Turning sharing on again keeps the install ID, and usage from the off period is never sent.

## Sub-features

- `preview`: the dialog shows the pending events after a dictation, with noon UTC timestamps.
- `ping`: the daily `openyap_active` ping carries the install ID, the version and the sharing state, and no theme or counts.
- `private`: the preview never contains the dictated text, the target app, the project, or the base URL.
- `confirm`: turning the switch off first asks "Turn off anonymous usage?". "Keep sharing" and Escape leave it on.
- `opt-out`: confirming with "Turn off" is saved, and the preview shows only the pending daily ping.
- `opt-in`: turning it on again keeps the install ID and skips the usage recorded while it was off.
- `notice`: the onboarding intro says OpenYap sends anonymous usage counts.

## How to get to it (user POV)

- Settings in the sidebar, then the About section.
- The onboarding intro, under the tabs, on a first launch.

## Driving it with control-openyap

Preconditions: a fresh `$C launch`. The instance runs unpackaged, so it never sends to PostHog. Only the preview and the saved settings can be checked.

- Notice: before configuring, `$C screenshot --path telemetry/notice.png` shows "OpenYap sends anonymous usage counts, never text." under the intro tabs.
- Dictate once: `$C configure-models`, then `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, `$C click --window pill --role button --name "Confirm recording"`, `$C sessions --wait-state delivered --count 1`.
- Preview: `$C click --role link --name Settings`, `$C click --role button --name "See what is sent"`, `$C wait --role dialog --name "Anonymous usage preview" --has-text openyap_usage`. `$C snapshot --path telemetry/preview.aria.txt` shows three events (the active ping, transcription and cleanup) with a timestamp ending `T12:00:00.000Z` and no `historical_migration`.
- Ping: `$C snapshot --path telemetry/ping.aria.txt` shows `openyap_active` first, with only `app`, `version`, `sharing: true` and `$process_person_profile: false` in its properties. Its `distinct_id` equals the usage events' install ID and `installId` in `$C settings`, which still shows `pingedDay: null` because this unpackaged instance never sends.
- Private: `grep` the snapshot for the delivered `finalText` from `$C sessions` and for the provider URL. Neither appears.
- Confirm: `$C press --key Escape`, `$C click --role switch --name "Share anonymous usage"`, `$C wait --role alertdialog --name "Turn off anonymous usage?"`, `$C screenshot --path telemetry/confirm.png`, `$C click --role button --name "Keep sharing"`. The switch keeps `aria-checked=true` and `$C settings` still shows `telemetry.enabled: true`.
- Opt-out: `$C click --role switch --name "Share anonymous usage"`, `$C click --role button --name "Turn off"`, `$C wait --role switch --name "Share anonymous usage" --attr-is aria-checked=false`. `$C settings` shows `telemetry.enabled: false`, `sentUsageId: null` and the same `installId`. Open "See what is sent" again. The preview shows one `openyap_active` event with `sharing: false`, no `openyap_usage` events and no theme, and the same install ID as before. Capture `$C screenshot --path telemetry/opt-out.png` and `$C snapshot --path telemetry/opt-out.aria.txt`.
- Opt-in: close the dialog with `$C press --key Escape`, dictate once more, then turn the switch back on and wait for `aria-checked=true`. `$C settings` shows the same `installId` and `sentUsageId` equal to the number of usage rows. Open the preview again. It contains one `openyap_active` event with `sharing: true` and no usage events, since the off-period usage was skipped. Capture `$C screenshot --path telemetry/opt-in.png` and `$C snapshot --path telemetry/opt-in.aria.txt`.

## Gotchas

- The real send to PostHog is not reachable here. Only a packaged app sends, and the hourly timer does not run in this instance.
- A backfill of earlier days, and its `historical_migration` flag, needs usage from past days. A fresh instance only has today's, so the unit tests in `src/main/telemetry/telemetry.test.ts` cover it.
- `installId` stays `null` until the first preview or send creates it, with sharing on or off.
- Once a packaged build has sent its ping for the UTC day, a sharing-off preview has an empty batch and reads "Nothing to send yet." The once-per-day rule, UTC rollover, retries and saved `pingedDay` are covered by unit tests.

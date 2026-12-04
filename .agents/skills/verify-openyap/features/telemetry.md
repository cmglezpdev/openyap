# Anonymous usage sharing

Settings → General has a "Share anonymous usage" switch, on by default, and a "See what is sent" button. The button opens a dialog with the exact JSON of the next send: one `openyap_usage` event per day, kind, provider and model, with counts and no dictated text, app or project. Turning sharing off keeps the install ID and stops sending. Turning it on again keeps the same ID, and usage from the off period is never sent.

## Sub-features

- `preview`: the dialog shows the pending events after a dictation, with a noon UTC timestamp for the day of the usage.
- `private`: the preview never contains the dictated text, the target app, the project, or the base URL.
- `opt-out`: turning the switch off is saved, and the preview says sharing is off.
- `opt-in`: turning it on again keeps the install ID and skips the usage recorded while it was off.
- `notice`: the onboarding intro says OpenYap sends anonymous usage counts.

## How to get to it (user POV)

- Settings in the sidebar, then the General section.
- The onboarding intro, under the tabs, on a first launch.

## Driving it with control-openyap

Preconditions: a fresh `$C launch`. The instance runs unpackaged, so it never sends to PostHog. Only the preview and the saved settings can be checked.

- Notice: before configuring, `$C screenshot --path telemetry/notice.png` shows "OpenYap sends anonymous usage counts, never text. Turn this off in Settings." under the intro tabs.
- Dictate once: `$C configure-models`, then `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, `$C click --window pill --role button --name "Confirm recording"`, `$C sessions --wait-state delivered --count 1`.
- Preview: `$C click --role link --name Settings`, `$C click --role button --name "See what is sent"`, `$C wait --role dialog --name "Anonymous usage preview" --has-text openyap_usage`. `$C snapshot --path telemetry/preview.aria.txt` shows two events (transcription and cleanup) with a timestamp ending `T12:00:00.000Z` and no `historical_migration`.
- Private: `grep` the snapshot for the delivered `finalText` from `$C sessions` and for the provider URL. Neither appears.
- Opt-out: `$C press --key Escape`, `$C click --role switch --name "Share anonymous usage"`, `$C wait --role switch --name "Share anonymous usage" --attr-is aria-checked=false`. `$C settings` shows `telemetry.enabled: false`, `sentUsageId: null` and the same `installId`. The preview now reads "Sharing is off, so nothing is sent."
- Opt-in: dictate once more, then turn the switch back on and wait for `aria-checked=true`. `$C settings` shows the same `installId` and `sentUsageId` equal to the number of usage rows. The preview reads "Nothing to send yet."

## Gotchas

- The real send to PostHog is not reachable here. Only a packaged app sends, and the hourly timer does not run in this instance.
- A backfill of earlier days, and its `historical_migration` flag, needs usage from past days. A fresh instance only has today's, so the unit tests in `src/main/telemetry.test.ts` cover it.
- `installId` stays `null` until the first preview or send creates it.

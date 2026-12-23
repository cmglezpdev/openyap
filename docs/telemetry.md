# Anonymous usage counts

## Summary

OpenYap sends anonymous usage totals to PostHog so the owner can see whether other people use it and publish totals such as hours of audio processed. Sharing is on by default. Settings → About has a switch and a preview of the exact pending JSON batch. Onboarding discloses the counts.

Only packaged builds that carry a PostHog key send. The release workflow takes the key from the repository variable `POSTHOG_KEY`. Development and local builds never contact PostHog.

## What leaves the Mac

Each batch carries the public PostHog project key and the events below. A batch with usage from an earlier UTC day also says `historical_migration: true`, so PostHog does not bill it as standard ingestion.

Every active install sends an `openyap_active` ping once per UTC day, including when sharing is off. This lets the owner count active installs without requiring usage sharing. The ping has these fields:

| Field | Value |
| --- | --- |
| `event` | `openyap_active` |
| `distinct_id` | The random installation UUID, the same one usage events use |
| `timestamp` | Current UTC day at noon, `<today>T12:00:00.000Z` |
| `properties.app` | `openyap` |
| `properties.version` | App version |
| `properties.sharing` | Whether anonymous usage sharing is on |
| `properties.$process_person_profile` | `false` |

The ping contains no theme or usage totals. It reuses the installation ID so that unique installs can be counted over a week or a month, including opted-out ones. That ID is random and says nothing about the person or the Mac. When usage sharing is on, each `openyap_usage` event contains these fields:

| Field | Value |
| --- | --- |
| `event` | `openyap_usage` |
| `distinct_id` | Random installation UUID, created on the first preview or send and kept when sharing is turned off and on |
| `timestamp` | Usage day at noon UTC, in ISO format, never the exact dictation time |
| `properties.app` | `openyap` |
| `properties.version` | App version |
| `properties.theme` | Selected theme |
| `properties.kind` | `transcription` or `cleanup`, identifying the model's role |
| `properties.provider` | `gateway`, `openrouter`, or `openai-compatible` |
| `properties.model` | Model identifier |
| `properties.requests` | Number of provider requests in the group |
| `properties.words` | Sum of word counts, with null treated as zero |
| `properties.audio_seconds` | Sum of audio seconds, with null treated as zero |
| `properties.cost_usd` | Sum of known costs, or null when every cost is unknown |
| `properties.$process_person_profile` | `false`, so PostHog does not create a person profile |

Text, target apps, bundle IDs, window titles, projects, history entries, dictation timestamps, hotkeys, provider base URLs, and provider keys never leave the machine through telemetry.

The PostHog project must discard IP addresses. That is a setting on the server, which the app cannot enforce. The PostHog free plan retains events for one year.

## Timing

The app checks about one minute after startup and then every hour, and sends the daily ping and the pending usage in one request. Usage is grouped by UTC day, role, provider and model and stamped at noon, so a late send counts toward the day the usage happened and no event shows when a dictation took place.

- The first send includes all earlier usage, from before the setting existed too.
- Turning sharing off keeps the installation ID. Usage recorded while it is off stays local for good.
- A failed send is tried again. If PostHog accepts a request but the response is lost, the next one repeats it, so the totals are not exact.

## Read the numbers in PostHog

- Active installs: unique `distinct_id` values of `openyap_active` per day, week or month, by `version` and `sharing`. This includes installs that did not dictate. A reinstall from scratch counts as a new install.
- Words dictated: filter to `kind = transcription`, because cleanup words are counted apart.
- `version` is the version that sent the batch, also for earlier usage.

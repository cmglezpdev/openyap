# S6. Anonymous usage counts

Date: 2026-12-03. Status: decided.

## Decision

Send anonymous usage totals to PostHog so the owner can see whether other people use OpenYap and publish totals such as hours of audio processed. Sharing is on by default. Settings → About has a switch and a preview of the exact pending JSON batch. Onboarding discloses the counts.

Only packaged builds that carry a PostHog key send. The key is not in the source: the release workflow reads the repository variable `POSTHOG_KEY` and passes it to the build as `MAIN_VITE_POSTHOG_KEY`. Changing the key in GitHub changes it for the next release without a code change. Development, local `pnpm dist` without the variable, and the built, unpackaged end-to-end app never contact PostHog. The preview works in all of them.

## What leaves the Mac

The batch envelope contains the public PostHog project key in `api_key` and an array in `batch`. The array is `[ping?, ...usageEvents]`. If any usage event covers a day before the current UTC day, the envelope also contains `historical_migration: true`. PostHog routes that batch through its historical pipeline without billing it as standard ingestion.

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
| `properties.provider` | `gateway` or `openai-compatible` |
| `properties.model` | Model identifier |
| `properties.requests` | Number of provider requests in the group |
| `properties.words` | Sum of word counts, with null treated as zero |
| `properties.audio_seconds` | Sum of audio seconds, with null treated as zero |
| `properties.cost_usd` | Sum of known costs, or null when every cost is unknown |
| `properties.$process_person_profile` | `false`, so PostHog does not create a person profile |

Text, target apps, bundle IDs, window titles, projects, history entries, dictation timestamps, hotkeys, provider base URLs, and provider keys never leave the machine through telemetry. The SQL query reads only grouping fields, counts, sums, and the maximum local usage ID. A strict shared schema defines the preview and sender payload.

Discard IP capture in the PostHog project. This is a server setting, not something the desktop client can enforce. The PostHog free plan retains events for one year.

## Timing and groups

Check for pending telemetry about one minute after startup, then hourly while the app runs. Send the daily ping and any shared usage in the same request. If the batch is empty, send nothing. Hourly batches reduce event volume and avoid exposing individual dictation times. There is no send on quit, so telemetry cannot delay shutdown.

One event represents each distinct `(UTC day, kind, provider, model)` group. The timestamp is `<day>T12:00:00.000Z`, so late sends and backfills count toward the day the usage happened without exposing the exact dictation time. This keeps totals queryable by day, role and model without a separate event for every request. Cleanup and transcription word counts remain separate, so a words-dictated total must filter to `kind = transcription`. Audio totals sum `audio_seconds`.

To read active installs in PostHog, count unique `distinct_id` values of `openyap_active` per day, week or month, with breakdowns by `version` and `sharing`. These counts include opted-out installs and installs that were open but did not dictate. Deleting the app's data folder creates a new ID, so a reinstall from scratch counts as a new install.

For usage totals, the version is the app version sending the batch, including when it backfills earlier usage.

POST the batch to `https://us.i.posthog.com/batch/` with plain `fetch` and a ten-second timeout. No SDK adds device properties or automatic events.

## Cursor and opt-out

The local `usage.id` only grows. Telemetry stores the last successfully sent ID in settings and selects rows with a larger ID.

- On the first run after upgrade, the cursor starts at zero. The first send backfills all earlier usage, including usage from before the setting was available.
- Turning sharing off keeps the installation ID and clears the cursor. The daily ping still sends, with `sharing: false`, and the preview shows it when pending.
- Turning sharing on keeps the installation ID, and starts the cursor at the current maximum ID. Usage recorded while sharing was off stays local.
- A successful HTTP response advances the cursor only when the batch included usage and sharing is still enabled with a non-null cursor. `Math.max` keeps a late response from moving the cursor back after an off/on cycle.
- Settings store `pingedDay`, initially null. Include the ping only when this value differs from the current UTC day. After success, save the ping's day and any cursor advance in one settings update. Turning sharing off or on preserves `pingedDay`.
- An error or non-2xx response logs a failure and keeps both the cursor and `pingedDay` for the next attempt. Only one send runs at a time.
- If a replacement database has fewer usage rows than the saved cursor, reset the cursor to zero so new usage can be sent.

The preview reads the same pending ping, groups, and historical flag without advancing the send cursor or marking the day as pinged. Counts can change before the next scheduled send. An empty batch is shown as "Nothing to send yet."

This is retry-based delivery. If PostHog accepts a request but its response is lost, the next attempt can repeat the ping or usage counts. It is not an exactly-once accounting system.

## Filtering noise

Public ingestion keys permit forged events. Filter website totals to app versions that have a published release. Treat an hourly event above 3,600 audio seconds as impossible and exclude it. Treat transcription ratios outside 1–4 words per audio second as suspicious. Apply that ratio only when `kind = transcription` and `audio_seconds > 0`; cleanup normally has no audio duration.

Batches can include usage accumulated across shutdowns or failed sends, so a legitimate catch-up batch can exceed the hourly audio threshold. The website's noise filter may exclude that usage.

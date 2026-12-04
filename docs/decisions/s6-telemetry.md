# S6. Anonymous usage counts

Date: 2026-12-03. Status: decided.

## Decision

Send anonymous usage totals to PostHog so the owner can see whether other people use OpenYap and publish totals such as hours of audio processed. Sharing is on by default. Settings > General has a switch and a preview of the exact pending JSON batch. Onboarding discloses the counts and the switch.

Only packaged builds that carry a PostHog key send. The key is not in the source: the release workflow reads the repository variable `POSTHOG_KEY` and passes it to the build as `MAIN_VITE_POSTHOG_KEY`. Changing the key in GitHub changes it for the next release without a code change. Development, local `pnpm dist` without the variable, and the built, unpackaged end-to-end app never contact PostHog. The preview works in all of them.

## What leaves the Mac

The batch envelope contains the public PostHog project key in `api_key` and an array in `batch`. If any event covers a day before the current UTC day, the envelope also contains `historical_migration: true`. PostHog routes that batch through its historical pipeline without billing it as standard ingestion. Each event contains these fields:

| Field | Value |
| --- | --- |
| `event` | `openyap_usage` |
| `distinct_id` | Random installation UUID, kept when sharing is turned off and on |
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

Send about one minute after startup, then hourly while the app runs. Hourly batches reduce event volume and avoid exposing individual dictation times. There is no send on quit, so telemetry cannot delay shutdown.

One event represents each distinct `(UTC day, kind, provider, model)` group. The timestamp is `<day>T12:00:00.000Z`, so late sends and backfills count toward the day the usage happened without exposing the exact dictation time. This keeps totals queryable by day, role and model without a separate event for every request. Cleanup and transcription word counts remain separate, so a words-dictated total must filter to `kind = transcription`. Audio totals sum `audio_seconds`.

To read versions per day in PostHog, count unique installs using `distinct_id`, group by day and break down by `version`. Version shares are among the installs that dictated that day, not among all installs. The version is the app version sending the batch, including when it backfills earlier usage.

POST the batch to `https://us.i.posthog.com/batch/` with plain `fetch` and a ten-second timeout. No SDK adds device properties or automatic events.

## Cursor and opt-out

The local `usage.id` only grows. Telemetry stores the last successfully sent ID in settings and selects rows with a larger ID.

- On the first run after upgrade, the cursor starts at zero. The first send backfills all earlier usage, including usage from before the setting was available.
- Turning sharing off clears the installation ID and cursor. Disabled runs send nothing and return no preview payload.
- Turning sharing on creates a new random installation ID and starts the cursor at the current maximum ID. Usage recorded while sharing was off stays local.
- A successful HTTP response advances the cursor to the batch's maximum ID only if sharing is still enabled with the same installation ID.
- An error or non-2xx response logs a failure and keeps the cursor for the next attempt. Only one send runs at a time.

The preview reads the same pending groups and historical flag without advancing the send cursor. Counts can change before the next scheduled send. An empty batch is shown as "Nothing to send yet."

This is retry-based delivery. If PostHog accepts a request but its response is lost, the next attempt can repeat those counts. It is not an exactly-once accounting system.

## Filtering noise

Public ingestion keys permit forged events. Filter website totals to app versions that have a published release. Treat an hourly event above 3,600 audio seconds as impossible and exclude it. Treat transcription ratios outside 1–4 words per audio second as suspicious. Apply that ratio only when `kind = transcription` and `audio_seconds > 0`; cleanup normally has no audio duration.

Batches can include usage accumulated across shutdowns or failed sends, so a legitimate catch-up batch can exceed the hourly audio threshold. The website's noise filter may exclude that usage.

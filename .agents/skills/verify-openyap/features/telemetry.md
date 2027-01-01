# Anonymous usage sharing

- Settings → About → `See what is sent` opens the preview. It shows one `openyap_active` ping and one `openyap_usage` event per day, kind, provider and model.
- `installId` is null until the first preview, or turning sharing back on, creates it. After that it stays the same.
- Usage recorded while sharing is off is never sent: turn it off, dictate, turn it on, and the preview has no usage event.
- Save `$C snapshot` of the preview and search it for the delivered text and the provider URL. Neither may appear.

This instance is unpackaged, so it never sends, and `pingedDay` stays null. The send, retries, day rollover and backfill are covered by `src/main/telemetry/telemetry.test.ts`.

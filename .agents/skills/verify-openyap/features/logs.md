# Logs

- The log is in `logs/` under the `userData` that `$C files` prints. Read it before `$C stop`.
- No line may hold the dictated text, the raw transcript or a provider's error message. Launch with `--raw-text "Verified raw transcript." --final-text "Verified dictation text."`, dictate once, set `$C provider --cleanup-error "cleanup offline"` and dictate again. Then search the files in `logs/` for all three: `$C grep-data` also finds the texts in the history database.
- Do not click Help → Show Logs. It opens a Finder window in front of the user's work.

Retention, day rollover and the line of each session end are covered by `src/main/app/log.test.ts` and `src/main/app/log-sessions.test.ts`.

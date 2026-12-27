# Logs

- The log is in `logs/` under the `userData` that `$C files` prints. Read it before `$C stop`.
- No line may hold the dictated text, the raw transcript or a provider's error message. Launch with `--final-text "Verified dictation text."` and set `$C provider --cleanup-error "cleanup offline"`, then search the log for both.
- Do not click Help → Show Logs. It opens a Finder window in front of the user's work.

Retention, day rollover and the line of each session end are covered by `src/main/app/log.test.ts` and `src/main/app/log-sessions.test.ts`.

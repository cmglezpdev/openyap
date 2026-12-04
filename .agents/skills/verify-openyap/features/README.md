# OpenYap verification map

This directory is the maintained source for verifying what a user can do in OpenYap. Read this index, then use the matching feature file as the recipe. `C` is `.claude/skills/verify-openyap/scripts/control-openyap.mjs`, run from the repo root.

## Baseline preconditions

- `pnpm build` has run since the last source change.
- `$C launch` succeeded, with the launch flags the feature file names.
- `$C doctor` reports `ok: true`.
- The baseline state is a first launch: no models, no keys, hotkeys `Option + D` and `Right Option`, pill disabled.
- Never drive an instance this run did not launch.

## Driving conventions

- Start each recipe from the baseline state unless its preconditions say otherwise. To get back to baseline, `$C stop` and `$C launch`.
- Treat every command as literal. Keep quoted names and flags unchanged.
- Prefer roles, labels, and test ids. Use `--css` only for `data-*` attributes (the pill, History rows) and toasts (`[data-sonner-toast]`).
- Wait with `$C wait`, `$C wait-audio`, or `$C sessions --wait-state`. Do not sleep.
- Provider behavior starts from the launch flags. Use `$C provider --clear` to recover a provider without restarting.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- Pill and Settings proof includes a screenshot, and an ARIA snapshot where the state has named elements.
- Mutation proof includes a second view of the stored value: `$C settings`, `$C files`, or a `$C reload` followed by a read.
- Dictation proof includes `$C sessions`, `$C requests`, and `$C files`.
- Save artifacts under `<feature>/` in the run folder so the feature is clear from the path.
- Report an entry point you could not reach with the command you tried and the precondition that was missing.
- Do not report a skipped entry point as verified through a different one. Hotkey entry points are not reachable in this instance. See each file's `Gotchas`.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph on the user-visible behavior. It then has exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with control-openyap` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and the observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Main window shell](./shell.md) covers themes, sidebar pinning, edge and keyboard peek, page headers, and chart hover.

- [Dictation](./dictation.md) covers record, confirm, transcription, cleanup, delivery, cancel, and overlapping recordings.
- [Models and API keys](./model-settings.md) covers named keys, the key of a role, the model list, choosing, typing and removing a model.
- [Hotkeys](./hotkeys.md) covers recording, rejecting, clearing, and persisting the Toggle, Hold, and Cancel shortcuts, and cancelling the recorder with a click outside.
- [Setup checklist](./onboarding.md) covers the intro, live permissions, required provider setup, a first dictation, and the banner after a revoke.
- [Pill states and position](./pill.md) covers the disabled pill, setup and error notices, a long error, hiding while idle, and dragging the pill.
- [History](./history.md) covers failed dictation retry, redo, copy, expand, live updates, and audio retention.
- [Dictionary](./dictionary.md) covers add, duplicate rejection, immediate save, and remove.
- [Prompt and test](./prompt.md) covers draft retention, save, reset, prompt tests and the test dictation.
- [Projects](./projects.md) covers title templates, validation, edits, and removals.
- [Tray](./tray.md) covers menu status, dictation toggle, page navigation, and hidden-window reopening.
- [Recording sound and media](./sound.md) covers the sound choice, its preview, and the pause-media setting.
- [Analytics](./analytics.md) covers totals, cost coverage, the requests table, filters, custom dates, and the activity calendar.
- [Anonymous usage sharing](./telemetry.md) covers the daily active ping, the preview, what it never contains, turning sharing off and on, and the onboarding notice.
- [Updates](./updates.md) covers the check, the changelog, install progress, both waits, restart, retries, and reaching the changelog while the sidebar peeks.
- [Real paste, global hotkeys and media](./live.md) covers paste into TextEdit and Cursor, shortcuts pressed in another app, and Music pausing. It runs outside the isolated instance and takes keyboard focus, so ask the user first.

## Proven recipes

Only recipes run end to end through `control-openyap` are listed here. Add a line when you prove another.

- `sound`, `hotkeys`, `projects`, `dictionary`, `pill`, `tray`, `onboarding`, and the `shell` navigation, theme, and peek bullets: re-run after the Settings, Dictionary, and sidebar redesign on commit `2677182`, runs `r1-20261201-161518`, `r1-20261201-161713`. Before that, all eleven features on commit `eecb84a`, run `default-20261130-041118`. Each file's first Gotcha names what was not run: `Show more` in History, Quit OpenYap in the tray, and the History handoff in onboarding.
- `dictation`: `Record` through `Proof`, on commit `9049e55`.
- `analytics`, and the recording and processing drag, hide-idle, and long-error bullets of `pill`: on commit `9dd0d7f`, run `analytics-20261204-031217`. Reported costs and the blocked-microphone notice were not driven. See each file's Gotchas.
- `updates`, and the Cancel, outside-click, and three-row reset bullets of `hotkeys`: on commit `9dd0d7f`, run `updates-20261204-031242`. Updates ran against the updater stand-in of `set-update`. The real updater was not run.
- `telemetry`: every bullet, on commit `902536e`, run `tel-20261204-164939`, built without a PostHog key. The notice text and the ping using the install ID with sharing off were re-run on commit `6cb6566`, run `tel2-20261204-165718`. The turn-off confirmation ran in run `tel3-20261204-171322`. The real send, the once-a-day ping rule and a multi-day backfill were not driven. See its Gotchas.
- `history`: Configure through Proof, run `default-20261130-031023`; one failed row became Ready to copy, clipboard fingerprint unchanged, no new session. That historical run removed audio; the current contract retains it.
- `shell`: all three themes pinned, hidden, and peeking; keyboard peek, Escape, persistence after reload, retained Prompt draft, chart hover, Advanced filters, and request dialog. Verified on `4ed72e2`, run `shell-smoke-20261201-033430`. The pure chrome test checked the Windows and Linux caption options. No native Windows or Linux window was opened.

# OpenYap verification map

Each file here is the recipe for one feature a user can reach. `C` is the driver from [SKILL.md](../SKILL.md), and `$C help` lists its commands and flags.

## Driving conventions

- Start each recipe from a fresh `$C launch` with the flags its preconditions name, unless the recipe says otherwise.
- Treat every command as literal. Keep quoted names and flags unchanged.
- Prefer roles, labels, and test ids. Use `--css` when none of those reaches the element, and pick the most stable hook: a `data-*` attribute, an `aria-label`, or a class such as `.capsule`.

## Proof and skip reporting

- Pill and Settings proof includes a screenshot, and an ARIA snapshot where the state has named elements.
- Mutation proof includes a second view of the stored value: `$C settings`, `$C files`, or a `$C reload` followed by a read.
- Save artifacts under `<feature>/` in the run folder. [SKILL.md](../SKILL.md) says how to publish them on the pull request.
- Report an entry point you could not reach, with the command you tried and the precondition that was missing.
- Do not report a skipped entry point as verified through a different one. Hotkey entry points are not reachable in this instance.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph on the user-visible behavior. It then has four H2 sections in this order:

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with control-openyap` starts with `Preconditions:` and pairs each user action with an exact command and the observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run, and what the recipe does not drive.

## Features

- [Main window shell](./shell.md) covers themes, sidebar pinning, edge and keyboard peek, page headers, Open at login, and chart hover.
- [Dictation](./dictation.md) covers record, confirm, transcription, cleanup, delivery, cancel, and overlapping recordings.
- [Models and API keys](./model-settings.md) covers named keys, the key of a role, the model list, choosing, typing and removing a model.
- [Hotkeys](./hotkeys.md) covers recording, rejecting, clearing, and persisting the Toggle, Hold, Cancel, Paste last, and optional page shortcuts, and cancelling the recorder with a click outside.
- [Setup checklist](./onboarding.md) covers the intro, live permissions, required provider setup, a first dictation, and the banner after a revoke.
- [Pill states and position](./pill.md) covers the disabled pill, setup and error notices, a long error, hiding while idle, dragging the pill, and the Notch position.
- [History](./history.md) covers failed dictation retry, redo, copy, expand, live updates, and audio retention.
- [Dictionary](./dictionary.md) covers words, section creation and deletion, word moves, and persistent section reordering.
- [Prompt and test](./prompt.md) covers draft retention, save, reset, prompt tests and the test dictation.
- [Projects](./projects.md) covers title templates, validation, edits, and removals.
- [Tray](./tray.md) covers menu status, dictation toggle, page navigation, and reopening the main window.
- [About](./about.md) covers the Settings row, tray and application menu entries, app identity, updates, project and author links, and themes.
- [Recording sound and media](./sound.md) covers the sound choice, its preview, and the pause-media setting.
- [Analytics](./analytics.md) covers totals, cost coverage, the requests table, filters, custom dates, and the activity calendar.
- [Anonymous usage sharing](./telemetry.md) covers the daily active ping, the preview, what it never contains, turning sharing off and on, and the onboarding notice.
- [Updates](./updates.md) covers the check, the changelog, install progress, both waits, restart, retries, and reaching the changelog while the sidebar peeks.
- [Logs](./logs.md) covers the daily log file, the started line, one line per finished dictation, and Help → Show Logs.
- [Real paste, global hotkeys and media](./live.md) covers paste into TextEdit and Cursor, shortcuts pressed in another app, and Music pausing. It runs outside the isolated instance and takes keyboard focus, so ask the user first.

[Main window shell](./shell.md) drives Settings `General` (Open at login), [pill.md](./pill.md) drives the `Position` radios, and [model-settings.md](./model-settings.md) drives `Replace key…`.

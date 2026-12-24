---
name: verify-openyap
description: Launch and drive the real OpenYap macOS dictation app (Electron main window and floating pill) in an isolated background instance, and capture proof. Use when a change to OpenYap must be shown working in the built app, when asked to verify, run, or screenshot OpenYap, or before claiming a dictation, Settings, hotkey, onboarding, or pill change works.
---

# Verify OpenYap

Drive the built app from the repo root with a Playwright Electron driver:

```sh
C=.claude/skills/verify-openyap/scripts/control-openyap.mjs
```

`$C help` lists every command and flag. Find the names of controls with `$C snapshot`. Before you drive a feature, read its file in `features/`: it holds only the traps and what the driver cannot prove.

## What the instance replaces

- User data starts empty in a temporary directory. `stop` deletes it, so read logs and files before.
- The windows are invisible, click-through and never take focus. Assert `visible` in `$C windows`, not `focused`. Use `--visible` only when the user asks to watch.
- Delivery is clipboard-only: the text goes to the system clipboard, and the app restores the old one about 80 ms later. The microphone is Chromium's fake device, and audio is muted.
- Transcription and cleanup go to a local fake provider, at the app's real network boundary.
- API keys use the real macOS Keychain. If a Keychain prompt appears, stop and tell the user.

A pass here does not prove real paste into another app, global hotkeys, or a real provider. Say so in the report. For those, ask the user and follow [features/live.md](features/live.md).

## Run

1. `pnpm build`, `$C launch`, `$C doctor`. Run `doctor` again after any result you did not expect. When it reports `buildMatchesLaunch` or `buildNotStale` as false, stop, build and launch again.
2. `$C configure-models`, unless setup or the model pages are under test: a first launch opens onboarding with the pill disabled.
3. Take the path a user takes: clicks, typed text and key presses. Never call `window.openyap` or `window.openyapApp` from the page, and never edit `settings.json` to reach a state. To dictate, click `Start recording` in the pill window, run `$C wait-audio`, and click `Confirm recording`.
4. Capture the state under test while it holds, such as a screenshot while recording, and again after. Check side effects beside what is visible: `sessions`, `requests`, `files`, `settings`, and `clipboard` before and after a delivery for the same SHA-256.
5. `$C stop` after every run, including a failed one. Never use `pkill` or `killall` on Electron, and never attach to an OpenYap the user started: they may have their own open. When `stop` reports `forced: true`, `final-state.json` may be incomplete, so do not use it as proof.

Traps of the driver:

- Pages stay mounted while hidden. Roles skip hidden pages, but `--label`, `--text` and `--css` do not, so start a CSS target on the main window with `.shell-page:not([hidden])`.
- A page scrolls inside its card, and `screenshot --full-page` does not expand it. Hover a control to bring it into view first.
- The accessible name of a menu item or a row often includes its shortcut, count or status. Use `--loose`.
- After a menu or a toast action, wait for the menu to unmount or run `$C shell` before the next key press. An Undo toast needs `--force` while it animates in.
- `sessions --count n` counts every session in that state since launch.
- Only `$C restart` proves persistence across processes. A `reload` does not.
- The system clipboard is shared. Do not run two deliveries at once, or one while `pnpm test:e2e` runs.

## Proof

Each run writes to `verify-artifacts/<instance>-<UTC timestamp>/`. Report the proof and every entry point you could not reach. A screenshot of the final screen alone is not proof.

When the branch has an open pull request, publish the screenshots of each feature as one PR artifact:

1. Look at every screenshot first. Never publish a `live.md` run, because it drives the user's real apps.
2. Write `report.md` in the feature's folder of the run: what the pull request changes, the fixture, one sentence per screenshot on what it proves with `![<alt text>](<file>.png)`, and what the run does not prove.
3. Publish it under the same name on every run, so a new run replaces it, and put the URL from `gh pr-artifact list <pr>` in your report:

   ```sh
   F=verify-artifacts/<run>/<feature>
   gh pr-artifact publish <pr> "$F/report.md#Verify: <feature>" --attach "$F/<file>.png#<alt text>"
   ```

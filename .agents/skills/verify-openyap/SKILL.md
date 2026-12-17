---
name: verify-openyap
description: Launch and drive the real OpenYap macOS dictation app (Electron main window and floating pill) in an isolated background instance, and capture proof. Use when a change to OpenYap must be shown working in the built app, when asked to verify, run, or screenshot OpenYap, or before claiming a dictation, Settings, hotkey, onboarding, or pill change works.
---

# Verify OpenYap

This skill drives the built app with `scripts/control-openyap.mjs`, a Playwright Electron driver. Read [features/README.md](features/README.md) and the matching feature file before you drive a feature.

Run every command from the repo root. In this skill, `C` means:

```sh
C=.claude/skills/verify-openyap/scripts/control-openyap.mjs
```

`$C help` lists every command and flag.

## What the instance replaces

- User data starts empty in a temporary directory. The driver never reads `~/Library/Application Support/openyap`.
- The windows run in the background, invisible and click-through. They take no focus and show no Dock icon. Screenshots still work.
- Delivery is clipboard-only. The text goes to the system clipboard, and the app restores the old clipboard about 80 ms later. Nothing is pasted into the user's focused app.
- The microphone is Chromium's fake device, which plays a steady tone.
- Audio is muted. Before a recipe records, set the sound to `Off` anyway with `$C click --role link --name Settings` and `$C click --section Sound --role radio --name Off`.
- Transcription and cleanup go to a local fake provider (`src/main/providers/test-server.ts`). It is the only mock, and it sits at the app's real network boundary.
- API keys use the real macOS Keychain. If a Keychain prompt appears, stop and tell the user.

A pass here does not prove real paste into another app, global hotkeys, or a real provider. Say so in the report.

## Launch and check

Run `pnpm build`, then `$C launch`, then `$C doctor`. Run `doctor` again after any result you did not expect. When it reports `buildMatchesLaunch` or `buildNotStale` as false, run `$C stop`, `pnpm build`, and `$C launch`.

A first launch has no models. The main window opens on onboarding and the pill is disabled. For any feature other than first-run setup and the model pages, run `$C configure-models` first. When the model pages are under test, follow [features/model-settings.md](features/model-settings.md) instead.

Use `--visible` only when the user asks to watch.

## Drive

- Pages stay mounted while hidden. Roles skip hidden pages, but `--label`, `--text` and `--css` do not, so start a CSS target on the main window with `.shell-page:not([hidden])`.
- In the background the main window never takes focus. Assert `visible` in `$C windows`, not `focused`.
- A main window page scrolls inside its card, and `screenshot --full-page` does not expand that scroll. Hover a control to bring it into view first.

## Proof

The driver writes each run to `verify-artifacts/<instance>-<UTC timestamp>/`, which is gitignored. It holds `actions.jsonl` (every command and result) and, after a clean `stop`, `final-state.json` (sessions, provider requests, and app files). When `stop` reports `forced: true`, the daemon had died or stopped answering, so `final-state.json` may be missing or incomplete and the user data is gone. Do not report that run's final state as proof.

- Drive the path a user takes: clicks, typed text, and key presses. Do not call `window.openyap` or `window.openyapApp` from the page, and do not edit `settings.json` to reach a state.
- Capture the state under test while it holds, such as a screenshot while recording, and again after. A screenshot of the final screen alone is not proof.
- Check side effects beside what is visible: `sessions` for the delivered text and target, `requests` for what reached the provider, `files` for recordings, `settings` for what was saved, and `clipboard` before and after a delivery for the same SHA-256.
- Never commit `verify-artifacts/` or other proof files. Report the proof, and publish its screenshots on the pull request.

## Publish to the pull request

When the branch has an open pull request (`gh pr view --json number -q .number`), publish the screenshots of each feature as one PR artifact. Without a pull request, skip this and say so in the report.

1. Look at every screenshot first. A run of this instance shows only empty user data and the fake provider. Never publish a [features/live.md](features/live.md) run, because it drives the user's real apps.
2. Write `report.md` in the feature folder of the run:
   - An H1 that names the feature and what the pull request changes.
   - One line with the recipe and the fixture the run used.
   - For each screenshot, a short heading, one sentence on what it proves, and `![<alt text>](<file>.png)` by file name.
   - What the run does not prove, the same as in your report.
3. Publish it from the repo root, with each screenshot attached under the same file name:

   ```sh
   F=verify-artifacts/<run>/<feature>
   gh pr-artifact publish <pr> "$F/report.md#Verify: <feature>" \
     --attach "$F/<file>.png#<alt text>" --attach "$F/<other>.png#<alt text>"
   ```

   The name `Verify: <feature>` stays the same across runs, so a new run replaces the artifact's content with a new version and adds no second artifact.

4. Put the artifact's URL from `gh pr-artifact list <pr>` in your report.

## Restart

Run `$C restart --instance <name>` to close Electron and relaunch it with the same isolated user data and fake provider. The reply reports the old and new process ids. Run doctor afterward. This proves persistence across processes. A renderer reload alone does not.

## Stop

Run `$C stop` after every run, including a failed one. Never use `pkill` or `killall` on Electron, because the user may have their own OpenYap or other Electron apps open.

## Isolation

- The system clipboard is shared. Do not run two dictation deliveries at once. Do not drive a delivery while `pnpm test:e2e` runs, because the e2e suite writes a sentinel to the clipboard.
- If the user copies something during the 80 ms delivery window, the app leaves their new content alone. Rerun the step before you report a clipboard failure.
- Never attach to or drive an OpenYap the user started (`pnpm dev` or a packaged app). The driver talks only to instances it launched.

## Not covered by this instance

These checks need the real platform, take over keyboard focus, and need Accessibility permission for the terminal. Run them only when the user agrees.

- For real paste, global hotkeys through the Swift helper's event tap, and Music pausing, follow [features/live.md](features/live.md).
- For a real provider, `OPENYAP_GATEWAY_KEY=<key> pnpm perf:dictation` runs dictations against the Gateway.

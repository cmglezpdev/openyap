---
name: verify-openyap
description: Launch and drive the real OpenYap macOS dictation app (Electron Settings window and floating pill) in an isolated background instance, and capture proof. Use when a change to OpenYap must be shown working in the built app, when asked to verify, run, or screenshot OpenYap, or before claiming a dictation, Settings, hotkey, onboarding, or pill change works.
---

# Verify OpenYap

OpenYap is an Electron app for macOS with two windows: `OpenYap` (History, Analytics, Dictionary, Speech to text, Cleanup, API keys, Settings, or the setup checklist) and `OpenYap Pill` (the floating capsule that records). This skill drives the built app with `scripts/control-openyap.mjs`, a Playwright Electron driver. Read [features/README.md](features/README.md) and the matching feature file before you drive a feature.

All commands run from the repo root. In this file `C` means:

```sh
C=.claude/skills/verify-openyap/scripts/control-openyap.mjs
```

Every command prints JSON with `ok` and exits 1 when `ok` is false. `$C help` lists all commands.

## What the instance is

- It runs the build in `out/` with a new, empty user-data directory under `$TMPDIR/openyap-verify-*`. It never reads `~/Library/Application Support/openyap`.
- It runs in the background, as `pnpm test:e2e` does: no Dock icon, no focus change, both windows invisible and click-through. Screenshots still work.
- `OPENYAP_PLATFORM=clipboard-only` replaces the paste keystroke. A delivery writes the text to the system clipboard and the app restores the old clipboard about 80 ms later. Nothing is pasted into the user's focused app.
- The microphone is Chromium's fake device, which plays a steady tone. No macOS microphone prompt appears.
- Chromium is launched with `--mute-audio`, so the recording sounds and previews are silent. Set the sound to `Off` anyway when a recipe records (see [features/sound.md](features/sound.md)).
- Transcription and cleanup requests go to a local fake provider (`src/main/providers/test-server.ts`) that the driver starts on a random port. This is the only mock, and it sits at the app's real network boundary.
- API keys are encrypted with the real macOS Keychain through `safeStorage`.

## Launch

Build first. The driver refuses to launch when `out/` is missing or older than `src/` or `native/macos-helper/`.

```sh
pnpm install --frozen-lockfile   # only when node_modules is missing
pnpm build                       # also builds the Swift helper, about 1 minute cold
$C launch
```

`launch` returns when the app is usable: the user-data path is confirmed, both windows exist, and the Settings renderer has drawn `main`. It prints `run`, `appPid`, `userData`, `providerUrl`, and the `artifacts` folder. A first launch has no models, so the pill is disabled until you configure Transcription, and the main window opens on the onboarding intro. For page features other than the first-run model recipe, use `$C configure-models` to establish a configured workspace before navigating.

Launch flags:

- `--accessibility denied` starts with Accessibility denied.
- `--microphone not-determined|granted|denied|restricted` controls the microphone permission status. The default is granted.
- `--raw-text <t>` and `--final-text <t>` set what the fake provider returns for transcription and cleanup. Defaults are `hello open yap` and `Hello OpenYap.`.
- `--transcription-error <msg>` and `--cleanup-error <msg>` make that provider call fail with HTTP 400.
- `--provider-delay <ms>` delays every provider POST, which keeps the pill in `Transcribing` long enough to act.
- `--model-count <n>` returns 2–1000 models from the local provider, for scrolling a model list. The default is 2.
- `--visible` shows the windows and lets them take focus. Use it only when the user asks to watch.
- `--instance <name>` names the instance (default `default`). Pass the same flag to every later command.

Change the running fake provider with `$C provider --transcription-error "Unavailable"`, `$C provider --cleanup-error "Unavailable"`, or `$C provider --clear`. Text can change with `--raw-text` and `--final-text`; `--clear` removes the errors and keeps the text.

## Doctor

Run this first, and again whenever a command fails in a way you did not expect:

```sh
$C doctor
```

It is read-only. `ok` is true only when all checks pass: the app process is alive, it uses the run's user-data directory, it runs this checkout, it is in clipboard-only mode, the pill window is open, `out/` has not been rebuilt since launch, `out/` is not older than the source, and the fake provider answers. It also reports `configured` (whether the pill can record), `windows`, `head` (commit, with `+dirty` when `src/` or `native/` has changes), and `artifacts`. When `buildMatchesLaunch` or `buildNotStale` is false, `stop`, `pnpm build`, and `launch` again.

## Drive

Pick a window with `--window main` (`settings` is an alias and remains the default) or `--window pill`. Narrow with `--section <aria-label>` (the Settings sections `Appearance`, `Hotkeys`, `Sound`, `Projects`) or `--group <name>` (`Toggle`, `Hold`, `Project rule <n>`). Then name the element with one of `--role <role> --name <name>`, `--label <label>`, `--testid <id>`, `--text <text>`, or `--css <selector>`. Names and labels match exactly unless you add `--loose`. `click` takes `--button right` to open a context menu.

```sh
$C click --role button --name "Add a key to start"
$C fill --label "Base URL" --value "http://127.0.0.1:1234"
$C click --role radio --name "whisper-1, OpenAI, No price listed"
$C press --key "Alt+Shift+KeyL"            # keydown / keyup for a lone modifier
$C wait --role status --name "Prompt state" --text-is Saved
$C wait --window pill --css '[data-state="recording"]' --count 1
$C attr --group Toggle --testid toggle-shortcut --attr aria-label
$C click --window pill --role button --name "Start recording"
```

`style --prop <CSS property>`, `rect`, and `animations` accept the same targets. They read computed styles, bounding/client/scroll dimensions and viewport size, or Web Animations timing and keyframes for every matching element. These commands never change the page. `measure --samples <n> --path <file.json>` samples rects, attributes, computed transform/opacity, and animation timing every 16 ms. It keeps references to the sampled elements so `connected: false` proves unmounting. `click --observe-css <selector> --samples <n> --path <file.json>` performs the normal user click and immediately samples those elements. `media --motion reduce|no-preference` emulates the system motion preference in the selected window.

`scroll --dx <px> --dy <px>` sends a mouse wheel at the pointer in the selected window. Hover a control in the scroll container first.

`wait` accepts `--state visible|hidden`, `--count`, `--has-text`, `--text-is`, `--value-is`, `--attr-is name=value`, `--style-is property=value`, `--enabled`, `--disabled`, `--in-viewport` (at least 99% inside the window, so a smooth scroll has ended; sub-pixel layout keeps a fully shown element just under 100%), and `--timeout <ms>` (default 10000). Use it instead of sleeping.

Stable handles in this app:

| Handle | Where |
| --- | --- |
| Regions `Appearance`, `Hotkeys`, `Sound`, `Projects`, each with an `h2`; radiogroup `Theme` with radios `Gradient`, `Graphite`, `Noise` | Settings |
| Region `In use`, buttons `Add a key to start`, `Key: <name>, <server>`, `Reload the list`, `Remove the model` or `Turn off cleanup`; radiogroup `Speech to text models` or `Cleanup models`, rows `[data-model="<id>"]` with a `radio`; textbox `Search models`; combobox `Sort by: …` | Speech to text, and Cleanup with the tab `Model` |
| Key form: buttons `Vercel AI Gateway`, `OpenAI-compatible`, `Add key`; labels `Name`, `API key`, `Base URL` | dialog `New API key`, and region `New key` in API keys |
| Buttons `Add key`, `Rename <name>`, `Actions for <name>`; menu items `Rename`, `Replace key…`, `Use for …`, `Delete`; links `Open Speech to text`, `Open Cleanup` on a used key | API keys |
| Groups `Toggle`, `Hold`; test ids `toggle-shortcut`, `hold-shortcut` (button named `Toggle: Option + D. Change`, text `Press keys` while it records); buttons `Cancel recording`, `Clear Toggle`, `Clear Hold`, `Reset to defaults`, `Use <shortcut> for Hold` | Hotkeys |
| Navigation `Main` with groups `Workspace` (`History`, `Analytics`, `Dictionary`) and `Models` (`Speech to text`, `Cleanup`, `API keys`), then `Settings` at the bottom; each link has `aria-current=page` when selected | main window |
| List `Dictations`, rows `[data-history-id]`, buttons `Retry`, `Clean again`, `Transcribe again`, `Copy`, `Expand text`, `Show less`. Pick one row's button with `--css '[data-history-id="<id>"] button:text-is("Copy")'` | History |
| Textbox `Add or find a word`; listbox `Dictionary words` with an `option` for each word; buttons `Remove <word>` (on hover), `Undo`, `Newest`, `A to Z`; textbox `Edit <word>`; context menu `Actions for <word>` with `Edit`, `Copy`, `Delete` | Dictionary |
| Label `Cleanup prompt`, buttons `Save`, `Discard`, `Reset to default`, status `Prompt state` (`Saved`, `Unsaved`); label `Text to clean`, buttons `Dictate`, `Run`, region `Result`, radiogroup `Last runs` | Cleanup, tab `Prompt and test` |
| Region `Projects`, groups `Project rule <n>` holding a row button named by its app, buttons `App: <name>` (opens combobox `App or bundle ID` and options such as `Use <bundle ID>`), labels `Window title pattern` and `Try a window title`, buttons `Add rule`, `Done`, `Delete rule`, `Undo` | Settings |
| Radiogroup `Recording sound` with radios `Felt` to `Off`, buttons `Play <sound>`; switch `Pause media while recording` | Sound |
| Text `Let OpenYap paste where you type`; button `Allow Accessibility`; banner text `OpenYap cannot paste without Accessibility permission` | onboarding, or the banner after a revoke |
| `.capsule` with `data-presentation` (`idle`, `recording`, `processing`), `data-configured`, `aria-disabled` | pill |
| Buttons `Start recording`, `Cancel recording`, `Confirm recording` | pill |
| `[data-session-id]` dots with `data-state`; notice `role=status` (setup, `Choose a speech to text model first.`) or `role=alert` (error) | pill |

The sidebar button is named `Sidebar`, with `aria-expanded` describing whether it is pinned. Command+B / Control+B also toggles it. When hidden, hover `--testid sidebar-edge` and wait for `[data-slot="sidebar-wrapper"]` to have `data-peek=true` before capturing a peek. Tab from the sidebar button also opens a keyboard peek; Escape closes it and returns focus to the button.

Commands that set up or read state:

- `$C shell` waits for finite motion and reads the theme, sidebar state, focused control, card/page bounds, heading count, and chart bar opacity. It never changes app state.
- `$C tray [--id toggle|history|settings|open|quit]` reads or clicks the captured tray menu. Prime the capture by starting and cancelling a recording from the pill first.
- `$C configure-models [--roles Transcription,Cleanup] [--key <key>]` saves a key and the models over IPC, pointed at the fake provider, and reloads the main window. Use it as a precondition for pill work. When the model pages are under test, follow [features/model-settings.md](features/model-settings.md) step by step.
- `$C wait-audio` waits until the current recording has an audible signal. Confirming earlier gives `No audio detected`.
- `$C sessions [--wait-state delivered] [--count n]` returns every session state the pill received (`recording`, `transcribing`, `cleaning`, `ready`, `delivering`, `delivered`, `cancelled`, `failed`) with `rawText`, `finalText`, `target`, plus notices.
- `$C requests` lists the requests the fake provider received.
- `$C files` lists `settings.json`, `secrets.json`, and `recordings/` in the user-data directory. `$C settings` prints `settings.json`.
- `$C grep-data --text <t>` scans every file in the user-data directory for a byte string, such as an API key that must not be stored in clear text.
- `$C clipboard [--equals <t>]` reports the length and SHA-256 of the system clipboard text. It never prints or changes the clipboard.
- `$C windows` reports each window's title, visibility, focus, and bounds.
- `$C drag --dx <px> --dy <px>` drags the pill capsule.
- `$C reload`, `$C close-window` (hides the main window), `$C activate` (the Dock-icon click), and `$C set-accessibility --value granted|denied` or `$C set-microphone --value not-determined|granted|denied|restricted` (the System Settings grant) stand in for user actions outside the app's own windows.

## Evidence

Each launch gets a folder `verify-artifacts/<instance>-<UTC timestamp>/`, which is gitignored. `launch`, `doctor`, and `stop` print its path.

- `actions.jsonl` is written for you: every command, its arguments, and its result, with timestamps.
- `final-state.json` is written at `stop`: all session states, provider requests, and app files at that moment.
- Add your own with `$C screenshot --window pill --path <feature>/<step>.png` (`--full-page` for Settings) and `$C snapshot --window pill --path <feature>/<step>.aria.txt`. Paths are relative to the run folder.

Proof standards:

- Drive the path a user takes: clicks, typed text, and key presses on the handles above. Do not call `window.openyap` or `window.openyapApp` from the page, and do not edit `settings.json` to reach a state.
- Capture the action and the state it produced. A screenshot of the final screen alone is not proof. Take one during the state under test (for example while recording) and one after.
- Check side effects next to what is visible: `sessions` for the delivered text and target, `requests` for what reached the provider, `files` for recordings kept or deleted, `settings` for what was saved, `clipboard` before and after a delivery for the same SHA-256.
- Say in the report what the instance replaces: the paste keystroke (clipboard-only), the microphone (fake tone), and the provider (local fake). A proof here does not cover real paste into another app, global hotkeys firing, or a real provider.
- When the plan needs committed evidence, copy the files into `docs/evidence/` under the phase prefix that directory uses. `verify-artifacts/` is never committed.

## Cleanup

```sh
$C stop
```

`stop` writes `final-state.json`, closes the app, stops the fake provider, deletes the run's user-data directory, and removes the instance state. It keeps the artifact folder. When the daemon no longer answers, `stop` signals only the two pids this run recorded, and only when their command line still names this run. Never use `pkill` or `killall` on Electron: the user may have their own OpenYap or other Electron apps open.

Run `stop` after a failed drive too. Afterwards `$C doctor` must report `No ready instance` and the artifact folder must still be there.

## Isolation

- Two instances can run together with different `--instance` names. Each has its own user-data directory and provider port.
- The system clipboard is shared. Do not run two dictation deliveries at once, and do not drive a delivery while `pnpm test:e2e` runs: the e2e suite writes a sentinel to the clipboard.
- A delivery replaces the user's clipboard for about 80 ms. If the user copies something in that window, the app leaves their new content alone.
- Never attach to or drive an OpenYap the user started (`pnpm dev` or a packaged app). This driver only talks to instances it launched.

## Not covered by this instance

These need the real platform, take over keyboard focus, and need Accessibility permission for the terminal. Run them only when the user agrees:

- Real paste, global hotkeys through the Swift helper's event tap, and Music pausing: follow [features/live.md](features/live.md).
- A real provider: `OPENYAP_GATEWAY_KEY=<key> pnpm perf:dictation` runs dictations against the Gateway.

## Where this skill sits

`pnpm test` proves the logic. `pnpm test:e2e` (build first) is ten tests that prove the built app starts, stays locked down, and completes a dictation. Everything else a user does is proven here, by driving the app as they would. When a change touches a feature, run that feature's recipe, and update the recipe when the behavior changes.

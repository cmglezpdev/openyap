# OpenYap build plan

OpenYap is an open source dictation app for macOS, written in Electron. You press a hotkey, speak, and the cleaned text is pasted where your cursor is. Windows and Linux come after macOS works.

This plan splits the build into four spikes and eleven pull requests. Each pull request is one change with its own evidence. An owner runs one pull request per session and checks its boxes. Nothing in this plan is built yet.

## Goal and definition of done

Version 0.1 is done when all of these pass on the packaged macOS app:

- You hold or toggle a hotkey in any app, speak, release, and the cleaned text appears at the cursor.
- You start a second dictation while the first is still processing. Both texts are pasted in the order you spoke them.
- Audio that was playing pauses when recording starts and resumes when recording stops.
- API keys are never written to disk in plain text and never reach a renderer process.
- The analytics page shows cost, requests, audio minutes, and words per day from real usage.

## Scope

Version 0.1 includes:

- A floating pill window at the bottom center of the screen. You can drag it. Its position is saved.
- A menu bar icon with a menu.
- Hotkeys for toggle mode and for hold mode, both configurable.
- Chained dictation.
- Automatic paste at the cursor.
- Two provider kinds: OpenAI-compatible with an optional base URL, and Vercel AI Gateway.
- Two independent model configurations, one for transcription and one for cleanup. Each has its own provider kind, base URL, key, and model.
- The target app of each dictation, and the project when OpenYap can infer it from the window title.
- A model picker filled from each provider's model list.
- A configurable cleanup prompt with a test, and a dictionary of custom words.
- Named API keys that each role chooses from.
- Pause and resume of system media.
- A history of dictations and an analytics dashboard.

Version 0.1 leaves out:

- The notch presentation. Spike S4 decides if Electron can do it. It ships after 0.1.
- Windows and Linux builds.
- Local models such as whisper.cpp.
- Meeting detection.

## Decisions already made

| Topic | Decision | Reason |
| --- | --- | --- |
| Shell | Electron 45 with electron-vite 6 | Electron 45 bundles Node 24, so `node:sqlite` works with no native module rebuild. |
| UI | React 19, TypeScript, Tailwind 4, shadcn/ui, Motion | The stack you asked for. Motion drives the pill and page transitions. |
| Charts | Recharts through the shadcn chart components | It matches the shadcn theme tokens, so the charts follow the black and gray palette. |
| AI calls | `ai`, `@ai-sdk/openai-compatible`, `@ai-sdk/gateway` | `openwhispr-proxy` already proves this path for transcription, cleanup, model lists, and cost metadata. |
| API keys | Electron `safeStorage` | It encrypts with a key held in the macOS Keychain. Windows uses DPAPI and Linux uses libsecret. |
| Data | One SQLite file through `node:sqlite`, plus one settings JSON file validated with zod | Same storage approach as the proxy. |
| Native code | One Swift helper process that talks JSON lines over stdio | Hold-to-talk, paste, and media control all need macOS APIs that Electron does not expose. |
| Packaging | electron-builder | It produces the signed and notarized dmg and supports auto-update. |
| Repository | One package, no monorepo | One app. Split later only if a second package appears. |

## Architecture

The main process owns all state. Renderer windows only draw and send intents.

```text
src/
	shared/        types and zod schemas used by every process
	main/
		dictation/   session state machine, ordered delivery queue
		providers/   OpenAI-compatible and Gateway adapters, model lists
		secrets/     safeStorage wrapper
		storage/     SQLite migrations, usage and history repositories
		platform/    one interface for hotkeys, paste, media. macOS adapter first
		windows/     pill window, main window, tray
	preload/       typed IPC bridge
	renderer/
		pill/        the floating pill and its animations
		app/         settings, dictionary, history, analytics
native/
	macos-helper/  Swift package
```

### The core data shape

Chained dictation is the reason to settle this shape before any UI. A dictation session is one recording and its results. Many sessions exist at once. At most one session records at a time.

```ts
export type SessionId = string & { readonly __brand: 'SessionId' }

type Base = { id: SessionId; seq: number; startedAt: number }

export type Session = Base & (
  | { state: 'recording' }
  | { state: 'transcribing'; audioPath: string }
  | { state: 'cleaning'; audioPath: string; rawText: string }
  | { state: 'ready'; audioPath: string; rawText: string; finalText: string; cleanupError: string | null }
  | { state: 'delivering'; audioPath: string; rawText: string; finalText: string; cleanupError: string | null }
  | { state: 'delivered'; audioPath: string; rawText: string; finalText: string; cleanupError: string | null; target: DeliveryTarget }
  | { state: 'cancelled' }
  | { state: 'failed'; audioPath: string; error: string; step: 'transcribing' }
  | {
      state: 'failed'
      audioPath: string
      error: string
      step: 'delivering'
      rawText: string
      finalText: string
      cleanupError: string | null
    }
)
```

These rules follow from this shape:

- `seq` increases with each recording. Delivery starts for session `n` only after every session below `n` is delivered, cancelled, or failed. A `delivering` session holds the queue until it settles.
- Transcription and cleanup run concurrently across sessions. Only delivery is ordered.
- `audioPath` stays with a session after delivery and after failure. History keeps the recording until the user deletes it. A failed session can be retried from history, so a network error never loses what you said. A delivery failure keeps `rawText` and `finalText`.
- History never pastes. A retry makes the text of its history row, outside the session list and the delivery queue, and you copy it by hand. The row becomes `recovered`, with no target. A retry skips a transcription that was already paid for.
- Cleaning or transcribing again also updates the history row only.
- A cleanup failure does not fail the session. The raw transcript is delivered and `cleanupError` records the reason. Every delivered session keeps its audio file. With no cleanup model configured, the raw transcript is delivered with no error.

A reducer in `src/main/dictation/` owns every transition. The pill, the tray, and the history page all render from the same session list.

### Usage records

Each provider call writes one row. The shape extends the proxy's `UsageRequest` and stays generic, so rows from the old proxy fit it.

```ts
type UsageRecord = {
	id: number;
	sessionId: SessionId | null;
	kind: 'transcription' | 'cleanup';
	createdAt: string;
	provider: 'openai-compatible' | 'gateway';
	model: string;
	text: string;
	elapsedMs: number | null;
	audioSeconds: number | null;
	inputTokens: number | null;
	outputTokens: number | null;
	costUsd: number | null;
	words: number | null;
};
```

- `text` is the raw transcript for a transcription and the cleaned text for a cleanup. `words` is counted from it.
- `elapsedMs` measures the whole provider call, from the request to the full text. It is not the time to the first token, so the page labels it "Elapsed". It is null when nobody measured it, as in the old proxy rows.
- `sessionId` is null for a row the app did not write. The app always writes one. The breakdown by app and by project skips rows without a session.
- `costUsd` is null when the provider does not report cost. The dashboard shows data coverage for null values, as the proxy dashboard does.
- The record holds no provider-specific field, such as a generation id. A script moves the old proxy rows in later. The app has no import button and no import code.

### Model configuration

Transcription and cleanup never share a configuration. Settings hold one `ModelConfig` per role.

```ts
type ModelConfig = {
	provider: 'openai-compatible' | 'gateway';
	baseUrl: string | null;
	keyRef: string;
	model: string;
};

type ModelSettings = { transcription: ModelConfig; cleanup: ModelConfig };
```

`keyRef` names an entry in the secrets store. Two roles can point at the same key, so one Gateway key serves both without a second paste.

### Delivery target

When the deliverer pastes a session, the helper reports where the text went. The delivered session stores the target. P8 adds it to the history row.

```ts
type DeliveryTarget = {
	bundleId: string;
	appName: string;
	windowTitle: string | null;
	project: string | null;
};
```

`project` is inferred, never asked. A table of rules per `bundleId` extracts the project from `windowTitle`. For example, VS Code and Cursor put the workspace folder name in the title, and most terminals put the working directory there. A window with no matching rule has a null project. You can add or correct rules in settings. The window title stays on this machine.

## What stays unproven until the spikes run

Four parts of the product depend on macOS behavior that this plan has not tested. Each one gets a throwaway spike in `spikes/`, run with the Prototype playbook. Each spike ends with a short decision record in `docs/decisions/`.

| Spike | Question | Fallback if the answer is no |
| --- | --- | --- |
| S1 | Can a frameless Electron window of type `panel` float above full-screen apps, take clicks without taking keyboard focus, and can the helper paste into the focused app with a synthetic Command+V? | Paste through the helper with the Accessibility API. |
| S2 | Can the Swift helper report key down and key up for a chosen shortcut and swallow the keystroke, so that Option+D does not type `∂`? | Use `uiohook-napi` for key up, or ship toggle mode only with Electron `globalShortcut`. |
| S3 | Can the helper detect that audio is playing and pause and resume it on macOS 26? Candidate: read the CoreAudio per-process output state, then send the media play key. | Mute system output during recording and restore the volume after. |
| S4 | Can an Electron window sit over the menu bar area around the notch? | Build the notch view as a native panel in the Swift helper, after 0.1. |

S1 runs first. If paste at the cursor fails, the product has no core loop.

Each spike writes only inside its own folder, `spikes/s1/` to `spikes/s4/`, and its own file in `docs/decisions/`. The spikes can be written in parallel. Test them by hand one at a time, because they all act on the same keyboard, clipboard, and media playback.

## Landing order

Spikes: S1, S2, S3, S4.

Pull requests: P1, P2, P3, P4, P5, P6, P7, P8, P9, P10, P11.

### Dependency graph

```text
S1 ─┐
S2 ─┤
S3 ─┤   (spikes are independent of each other and of P1 to P4)
S4 ─┘

P1 ── P2 ── P3 ── P4 ─┬─ P5 ── P6 ── P7      native lane, needs S1, S2, S3
                      ├─ P8 ── P9            renderer lane
                      └─ P10                 needs P3 and P8
P1 ── P11                                    can start any time after P1
```

- P1 to P4 land in sequence on trunk.
- After P4, the native lane and the renderer lane run in parallel. The native lane edits `native/` and `src/main/platform/`. The renderer lane edits `src/renderer/app/` and `src/main/storage/`. The two lanes share no files.
- P5, P6, and P7 stay in sequence because all three edit the helper's command dispatch.
- Milestone M1 is reached after P6. From M1 you can use OpenYap for daily dictation.

### Review-gated pull requests

P3, P5, P6, P7, P8, P9, and P10 change what you see or touch. Each one waits for your review before merge.

## Spikes

### S1. Pill window and paste at the cursor

Decision record: `docs/decisions/s1-pill-window-and-paste.md`.

- [x] Build a bare Electron app with one transparent `panel` window, always on top. Evidence: `spikes/s1/app/main.js`.
- [x] Build a Swift command line tool that posts Command+V with `CGEvent`. Evidence: `spikes/s1/tool/main.swift`.
- [ ] Pass: with TextEdit focused, a click on the pill leaves the TextEdit caret blinking, and the tool pastes the clipboard text into TextEdit. The paste passes in 42 of 43 runs, `spikes/s1/out/focus-matrix.txt`. The click is not settled, because a synthetic click does not behave like a real click. Run `spikes/s1/check-click.sh` and click the pill once.
- [x] Pass: the pill stays visible over a full-screen Safari window. Evidence: `spikes/s1/out/fullscreen.txt` and `spikes/s1/out/fs-panel-skip1.png`.
- [x] Print the bundle id and the focused window title of the frontmost app through the Accessibility API. Evidence: `spikes/s1/out/titles.txt`.
- [ ] Pass: the printed title contains the folder name for VS Code or Cursor, for Ghostty or Terminal, and for one browser chat tab. Record which apps give no usable title. Cursor passes. Ghostty gives the title `👻`, which is not usable. Terminal and a browser chat tab are not tested.
- [x] Record the window options that worked and the permission prompts that appeared. No prompt appeared, because the tool used the grants of T3 Code.

### S2. Key down and key up

- [x] Build a separate Swift command line tool in `spikes/s2/` with a `CGEventTap` that prints `down` and `up` for one shortcut.
- [x] Pass: holding Option+D prints one `down`, then one `up` on release, and TextEdit receives no `∂`. Evidence: 5 of 5 synthetic presses, in `spikes/s2/out/run.txt`. A physical press is not yet confirmed.
- [x] Measure the delay between the physical key press and the printed line. Fail above 50 ms. Evidence: 420 synthetic presses, median 0.31 ms to 0.46 ms per round, slowest 13.0 ms, measured from the event timestamp, in `spikes/s2/out/latency.txt`.
- [ ] Record which permission the tap needs, Accessibility or Input Monitoring. Open: the tap works with both granted and fails with neither. The single-permission test needs a manual grant.
- Decision record: [`docs/decisions/s2-key-down-key-up.md`](decisions/s2-key-down-key-up.md). No fallback needed.

### S3. Media pause and resume

- [x] Build a separate Swift command line tool in `spikes/s3/` with `media status`, `media pause`, and `media resume`.
- [x] Pass: with a YouTube video playing in a browser, `pause` stops it and `resume` restarts it.
- [x] Pass: with Spotify or Music playing, the same. Tested with Music. Spotify is not installed.
- [x] Pass: with nothing playing, `pause` then `resume` starts nothing.

Result: yes, without the fallback, but not with the candidate. The CoreAudio flag with the play key starts paused media. P7 uses MediaRemote. See [the S3 decision record](decisions/s3-media-pause-resume.md).

### S4. Notch placement

- [x] Place an Electron window at the top center of the built-in display, over the menu bar. Evidence: `spikes/s4/out/desktop/shot-panel_status.png`.
- [x] Pass: the window draws beside the notch and stays there across Spaces. Evidence: `spikes/s4/out/run-fs-transform0.jsonl`. The Space change tested is a full-screen Space.
- [x] If Electron clamps the window below the menu bar, record that and stop. Electron clamps only below level `status`. Recorded in `docs/decisions/s4-notch-placement.md`.

## Pull requests

### P1. Scaffold

- [x] Depends on: nothing.
- [x] Files: repository root, `src/` skeleton, `.github/workflows/ci.yml`. Evidence: `git diff --stat main..p1-scaffold`.
- [x] Change: `git init`, electron-vite project with React, TypeScript, Tailwind, and shadcn/ui. Add oxlint, vitest, Playwright for Electron, an MIT license, and a README. Evidence: `package.json` pins Electron 45.5.0, electron-vite 6.0.0, React 19.3.1, TypeScript 7.0.2, Tailwind 4.3.5, and shadcn 4.23.1. `pnpm lint` and `pnpm typecheck` exit 0.
- [x] Result: `pnpm dev` opens an empty dark window. Evidence: [the window captured from `pnpm dev`](evidence/p1-dev-window.png).
- [x] Unit: `pnpm test` runs one passing sample test. Evidence: `the app identifies itself as OpenYap` in `src/shared/app.test.ts`, 1 of 1 passed.
- [x] Live: a Playwright test launches the built app and asserts that the window title is `OpenYap`. Evidence: `the built app opens a dark OpenYap window` in `tests/e2e/app.spec.ts`, 1 of 1 passed.
- [x] Perf: record cold start time to first window as the baseline. Fail above 1.5 s on your machine. Baseline: median 198 ms over 10 runs, range 193 ms to 208 ms, 0 failed runs, from `pnpm perf:cold-start` on an Apple M5 Pro with macOS 26.7. It measures process spawn to `ready-to-show` on the unpackaged build with warm disk caches. The limiter is not profiled.
- [x] CI runs lint, typecheck, unit tests, and the Playwright test on a macOS runner. Evidence: [run 46107362016](https://github.com/cmglezpdev/openyap/actions/runs/46107362016) passed on `d914a18`, on the `macos-26-arm64` image. Every step from `pnpm lint` to `pnpm test:e2e` succeeded.

### P2. Dictation session core

- [x] Depends on: P1. Evidence: P1 merged as pull request #1, commit `1b038ff` on `main`.
- [x] Files: `src/shared/`, `src/main/dictation/`. Evidence: `git diff --stat main..p2-dictation-core` lists `src/shared/session.ts`, four files in `src/main/dictation/`, and this plan.
- [x] Change: the `Session` type, the reducer, and the ordered delivery queue. Transcriber, cleaner, and deliverer are injected functions. No Electron imports. Evidence: `Session` in `src/shared/session.ts`, `transition` and `nextDeliverable` in `src/main/dictation/reducer.ts`, and `createDictation` in `src/main/dictation/dictation.ts`, which takes `transcribe`, `clean`, and `deliver`. The delivery queue is the `nextDeliverable` selector over the session list. `rg -n "electron|node:fs" src/main/dictation src/shared/session.ts` prints nothing. `pnpm lint` and `pnpm typecheck` exit 0.
- [x] Result: a pure TypeScript module with no UI. Evidence: the three source files import only each other. `pnpm test` passes 23 of 23 tests in the `node` environment.
- [x] Unit: three sessions whose pipelines finish in the order 3, 1, 2 are delivered in the order 1, 2, 3. Evidence: `three sessions whose pipelines finish in the order 3, 1, 2 are delivered in the order 1, 2, 3` in `src/main/dictation/dictation.test.ts`, passed. The test fails when `nextDeliverable` is changed to return any `ready` session.
- [x] Unit: a failed session 1 does not block the delivery of session 2. Evidence: `a failed session 1 does not block the delivery of session 2` in `src/main/dictation/dictation.test.ts`, passed.
- [x] Unit: a cancelled recording never reaches the transcriber. Evidence: `a cancelled recording never reaches the transcriber` in `src/main/dictation/dictation.test.ts`, passed. The test fails when `cancel` is changed to start the pipeline.
- [x] Unit: a second `start` while a session records is rejected. Evidence: `a second start while a session records is rejected` in `src/main/dictation/dictation.test.ts`, passed.
- [x] Live: not applicable. P3 drives this module through the real app. Evidence: `src/main/index.ts` does not import `src/main/dictation/`, so the app cannot reach this code yet.
- [x] Perf: not applicable. The module does no I/O. Evidence: the module has no import outside `src/shared/session.ts` and its own folder, and uses no timer.

### P3. Audio capture and the pill window

- [x] Depends on: P2. Uses the window options recorded by S1. Evidence: the P2 core and shared session shape have no diff from `e4b6529`. `src/main/windows/pill.ts` uses all S1 panel options, including sandboxing, `showInactive()`, and the full-screen workspace settings.
- [x] Files: `src/main/windows/pill.ts`, `src/preload/`, `src/renderer/pill/`. Evidence: `pnpm build` emits both HTML entries and a standalone sandbox-compatible preload. `src/shared/pill.ts` shares the presentation model and capsule dimensions with main, which resizes the native window around its center and bottom. See [build output](evidence/p3-build.txt).
- [ ] Change: the pill window, microphone permission request, recording with `MediaRecorder`, a live level meter, and typed IPC to the session core. A fake transcriber returns fixed text after 2 s. Evidence: all ten live tests pass, including permission denial, camera denial, main-window microphone denial, and a normal-run call to `systemPreferences.askForMediaAccess('microphone')`. That last test substitutes a denied API response. Missing: observing the native first-use dialog on a fresh macOS account. This Mac reports `granted` without fake-media flags; no permission was reset. Fake-device runs skip the system API in one place, `src/main/permissions.ts`. See [live output](evidence/p3-e2e.txt).
- [x] Result: click the pill to record, confirm to stop, cancel to discard. The idle capsule has ten static dots. Recording shows cancel, ten live frequency bars, and confirm. Processing shows the oldest session's label, a four-point icon, and an animated orange-to-violet border. Content cross-fades and width transitions respect reduced motion. One indicator per session in flight stays in the DOM. Evidence: [idle](evidence/p3-pill-idle.png), [recording](evidence/p3-pill-recording.png), and [processing](evidence/p3-pill-processing.png) screenshots from the live test. The cancel, audio-bar, chaining, and drag tests pass.
- [x] Unit: the pill view renders each `Session` state. Evidence: `src/renderer/pill/PillView.test.tsx` renders all eight states with `react-dom/server`, checks the indicator count, and tests `presentationOf` for idle, recording priority, and the oldest processing session. Both state tables use `Record<Session['state'], ...>`, so a new state requires an entry. Recorder tests cover cancel, pending stops, duplicate and stale audio, save failure, and late saves. Settings tests cover valid and invalid input. IPC tests cover invalid payloads and the 100 MiB cap. `pnpm test` passes 56 tests across eight files. See [unit output](evidence/p3-unit.txt).
- [x] Live: with a fake microphone stream, start and confirm a recording, then assert that one audio file larger than 1 kB exists. Evidence: `start and confirm save exactly one microphone recording larger than 1 kB` checks the file count, size, and WebM header. Every test verifies its temporary `--user-data-dir` through `app.getPath('userData')`. See [live output](evidence/p3-e2e.txt).
- [x] Live: cancel a recording without saving audio or starting transcription. Evidence: `cancel discards the microphone capture without an audio file or transcription` observes `cancelled`, no `transcribing` broadcast, and zero audio files. See [live output](evidence/p3-e2e.txt).
- [x] Live: the bars follow microphone audio, including with reduced motion enabled. Evidence: `frequency bars follow fake microphone audio and idle has no bars or animation loop` takes 25 samples over about 2 s. The fake microphone tone produces a maximum height of 27.59 px and a largest per-band spread of 23.59 px. Idle has zero bar elements, zero running animations, and no frame-loop increments before or after recording. The capture reads ten frequency bands through `getByteFrequencyData` and writes smoothed CSS variables through a ref. See [live output](evidence/p3-e2e.txt).
- [x] Live: start a second recording within 1 s of stopping the first. Both sessions reach `ready`. Evidence: `a second recording starts under 1 s after stop and both ready states reach the pill` measures 224.80 ms from the confirm pointer event to the second `recording` broadcast and records both `ready` broadcasts. See [live output](evidence/p3-e2e.txt).
- [x] Live: drag the pill, restart the app, and the pill reopens at the saved position. Evidence: `pointer drag persists the pill position across a restart` drags by -100, -80, closes, checks settings, and relaunches with the same temporary directory. `the capsule body drags in recording and processing while the controls stay clickable` covers the other presentations. Unit tests clamp expanded windows and disconnected displays. The native window leaves 4 px around the capsule and reserves the indicator row only for active presentations. See [live output](evidence/p3-e2e.txt).
- [x] Perf: time from click to the `recording` state. Fail above 150 ms. Evidence: `pnpm perf:pill` measures pointerup to the broadcast reaching the pill. Eleven runs: median 1.90 ms, range 0.80–2.40 ms, zero failed runs. First MediaRecorder start call/event: 124.00/183.40 ms. Ten warm runs: start-call median 23.20 ms, range 18.20–31.60 ms; start-event median 83.00 ms, range 78.30–91.60 ms. All eleven audio files contain 4,924–33,904 bytes and every microphone track ends. A separate startup CPU profile has 90.30 percent idle samples, consistent with waiting for the media pipeline. See [latency and CPU runs](evidence/p3-perf-pill.txt), [diagnostic profile](evidence/p3-profile.txt), and `scripts/profile-pill.mjs`. Cold start passes: median 243.5 ms, range 239–289 ms, ten runs, zero failures. See [cold-start runs](evidence/p3-cold-start.txt).
- [x] Perf: pill idle CPU. Fail above 1 percent with no session in flight. Evidence: `pnpm perf:pill` selects the pill renderer by its OS process id, verifies it differs from the main-window renderer, settles for 3 s, then samples `app.getAppMetrics()` six times over 12 s. Median 0.00092 percent, range 0–0.06725 percent. No idle frame requests. Extra measurements with no fail limit: recording median 1.0983 percent, range 1.0368–1.1453 percent, six 300 ms samples; processing median 0.7092 percent, range 0.6805–0.8683 percent, five 250 ms samples. See [CPU runs](evidence/p3-perf-pill.txt). Open: in a review rerun, `pnpm perf:pill` failed 1 of 16 times. The confirm button never appeared after run 9 started recording, and the script timed out. The next 15 runs passed. The cause is not known.
- [ ] Waits for your review.

### P4. Providers, secrets, and real transcription

- [x] Depends on: P3. Evidence: P3 merged as pull request #3, commit `33e586c` on `main`.
- [x] Files: `src/main/providers/`, `src/main/secrets/`, `src/renderer/app/settings/`. Evidence: `git diff --stat main..p4-providers`. The diff also adds `src/shared/settings.ts`, `src/shared/app-ipc.ts`, `src/preload/app.ts`, `src/main/pipeline.ts`, and `src/main/app-handlers.ts`, and turns `src/main/storage/settings.ts` into a store, because the settings page needs its own IPC and one owner for `settings.json`.
- [x] Change: the two provider kinds, `safeStorage` for keys, model listing, real transcription, and cleanup with the prompt and the dictionary. A minimal settings page edits the two `ModelConfig` values, one for transcription and one for cleanup. Evidence: the `providers` registry in `src/main/providers/index.ts`, `createSecretStore` in `src/main/secrets/store.ts`, `createPipeline` in `src/main/pipeline.ts`, and [the settings page](evidence/p4-settings.png). The OpenAI-compatible kind uses `@ai-sdk/openai` for transcription, because `@ai-sdk/openai-compatible` has no transcription model. `pnpm lint`, `pnpm typecheck`, and `pnpm build` exit 0. The page has no editor for the prompt or the dictionary. P8 adds them.
- [x] Result: a recording produces cleaned text on the clipboard. Evidence: `a recording produces cleaned text on the clipboard and no key bytes in app data` in `tests/e2e/providers.spec.ts`, passed. It configures both roles through the settings page, records through the pill, and reads the clipboard. See [live output](evidence/p4-e2e.txt).
- [x] Unit: transcription on Gateway and cleanup on a custom base URL work in the same session, each with its own key. Evidence: the test with that name in `src/main/pipeline.test.ts`, passed. Each local server saw only its own key. See [unit output](evidence/p4-unit.txt), 117 of 117 passed.
- [x] Unit: each adapter against a local HTTP server that imitates `/models`, `/audio/transcriptions`, and `/chat/completions`. Evidence: `each adapter against a local HTTP server` in `src/main/providers/providers.test.ts`, passed for both kinds. The Gateway package does not use those three paths. Its server imitates `/config`, `/transcription-model`, and `/language-model`, the paths `@ai-sdk/gateway` 4.0.156 calls.
- [x] Unit: the dictionary words appear in the cleanup request. Evidence: `the dictionary words appear in the cleanup request` in `src/main/providers/providers.test.ts`, passed. It asserts on the HTTP body the server received.
- [x] Unit: no IPC channel returns a stored key. The renderer receives only the last four characters. Evidence: `no IPC channel returns a stored key` in `src/main/app-handlers.test.ts`, passed. It iterates the `requests` table, so a new channel is covered without a test change. It also covers a provider error that echoes the key and the session broadcasts of a failed dictation. The test fails when `addKey` is changed to return the key. See [the mutation run](evidence/p4-security-mutation.txt).
- [x] Live: with a real Gateway key, record a sentence that contains a dictionary word and assert that the clipboard holds that word with the correct spelling. Evidence: the test with that name in `tests/e2e/providers.spec.ts`, passed with `OPENYAP_GATEWAY_KEY` set. `openai/whisper-1` wrote "OpenYAP" and `openai/gpt-4o-mini` returned "OpenYap". See [live output](evidence/p4-live.txt). The first dictionary wording failed 1 of 3 runs, because the model kept "OpenYAP". With the current wording the test passed 6 of 6 runs. The speech is a macOS `say` recording fed through the fake microphone, not a human voice. The test passes `--no-sandbox`, because the sandboxed audio service cannot read the capture file. CI skips this test.
- [x] Live: `grep` the app data directory for the key. Pass on zero matches. Evidence: both tests in `tests/e2e/providers.spec.ts` search every file under the user data directory for the key bytes, while the app runs and after it quits, and assert zero matches. The live run did this with the real key and the real macOS Keychain. No Keychain prompt appeared.
- [x] Perf: time from stop to clipboard for a 10 s recording, split into transcription and cleanup. Record the baseline. No fail number, because the network dominates. Baseline: stop to clipboard median 3,146 ms, range 2,455 ms to 8,146 ms. Transcription median 2,330 ms, range 1,427 ms to 7,115 ms. Cleanup median 1,008 ms, range 796 ms to 1,121 ms. One run had a 7,115 ms transcription call. Measured again after the silence check and the final cleanup prompt; the first baseline had a 3,468 ms median. Five runs, zero failures, from `pnpm perf:dictation` on an Apple M5 Pro, with `openai/whisper-1` and `openai/gpt-4o-mini` on the Gateway and a 10 s `say` recording. Each run checks that the clipboard equals the delivered text. The two provider calls add up to about 99 percent of the total. That is from the stage times, not from a profile. See [the runs](evidence/p4-perf-dictation.txt). This P4 evidence predates the P5 deliverer and is waiting for a real-provider rerun with the corrected benchmark.

Added after a manual test of the first version:

- [x] Without a transcription model, the pill is disabled and records nothing. Hover shows `Choose a speech to text model first.` A toggle shows the same hint for 6 s, and a click opens Speech to text. Saving a transcription model enables the pill with no restart. Evidence: `the pill is disabled on first launch, shows setup help, records nothing, and enables when transcription is saved` in `tests/e2e/notices.spec.ts`, passed, and `an unconfigured transcription rejects toggle, starts no session, and shows the setup notice` in `src/main/capture-controller.test.ts`, passed. See [disabled](evidence/p4-pill-disabled.png) and [hint](evidence/p4-pill-setup-popup.png).
- [x] Without a cleanup model, the raw transcript is delivered with no error and the audio stays. Evidence: `src/main/capture-controller.test.ts`. The updated expectation in `tests/e2e/notices.spec.ts` has not been run for this change.
- [x] A failed cleanup delivers the raw transcript, shows the error, and keeps the audio. Evidence: `a failed cleanup delivers the raw transcript, reports the cleanup error, and keeps the audio` in `src/main/capture-controller.test.ts`, passed. No live test covers this case.
- [x] A failed transcription or delivery shows an `Error` popup above the pill and keeps the audio. Evidence: `a transcription provider error shows the Error popup with its reason and keeps the audio` in `tests/e2e/notices.spec.ts`, passed. See [the popup](evidence/p4-pill-error-popup.png). Microphone and save errors use the same popup.
- [x] A silent recording is never sent to a provider. Evidence: `a silent capture shows No audio detected, sends no provider request, and leaves no audio file` in `tests/e2e/notices.spec.ts`, passed. The threshold is a peak of 0.0001, which is -80 dBFS. The fake tone peaks at 1.0 and the silent capture at 0, see [the measurement](evidence/p4-silence.txt). The threshold has not been tried against a real microphone in a quiet room. Room noise above it reaches the provider, and `an empty transcript fails the session with No speech detected and calls no cleanup` covers that case when the transcript comes back empty.
- [x] Audio stays after a successful delivery and after history recovery. Evidence: `a delivered session with no error keeps its audio` in `src/main/capture-controller.test.ts` and `src/main/history-actions.test.ts`. E2E expectations now require retained recordings; e2e was not run for this change.

Added after the review before merge:

- [x] An invalid `settings.json` is moved aside and never costs a stored key. Evidence: `invalid settings survive launch, pill drag, quit, and relaunch without losing keys` in `src/main/app-handlers.test.ts`, passed. Keys with no model that uses them stay until the user deletes them. The test that deletes them at launch is gone.
- [x] One key that cannot be decrypted does not block Settings. Evidence: `listing new keys never decrypts and legacy unreadable keys do not hide healthy keys` in `src/main/secrets/store.test.ts` and `an unreadable key stays visible and can be replaced while Save and Clear succeed` in `tests/e2e/settings.spec.ts`, passed.
- [x] The pill returns to its exact place after a notice closes at a screen edge. Evidence: `a notice resize returns the pill to its exact anchor at screen edges` and `a drag moves the window even when the size comes from its current bounds` in `src/main/windows/position.test.ts`, passed. Not seen on a real screen edge.
- [x] Changing the provider or the base URL clears the selected key, and Gateway accepts no base URL. Evidence: `changing provider or base URL clears the selected stored key until explicitly reselected` in `src/renderer/app/settings/form.test.ts` and `Gateway IPC rejects a custom base URL for listing and saving before provider access` in `src/main/app-handlers.test.ts`, passed. A key is still not bound to one host. P8 has that box.
- [x] Provider errors carry no response body and at most 200 characters, and the key is redacted raw, base64 and URL-encoded. Model listing stops after 10 s. Evidence: `model listing hides response bodies and retains HTTP status`, `stalled model listing aborts after ten seconds` and `provider errors redact raw, base64, and URL encoded keys before bounding single-line messages` in `src/main/providers/providers.test.ts`, passed.
- [x] A base URL must be `https://`, or `http://` on this machine only, with no credentials, query string or fragment, and the card says so. Evidence: the `base URLs` tests in `src/shared/settings.test.ts` and `source edits clear the key selection and incomplete base URLs show an inline explanation` in `tests/e2e/settings.spec.ts`, passed. A plain `http://` server on the local network is refused.
- [x] The Settings window has a Content Security Policy. Evidence: `the packaged Settings CSP blocks inline scripts and renderer network access` in `tests/e2e/app.spec.ts`, passed.
- [x] An e2e run leaves tracked evidence alone unless `OPENYAP_WRITE_EVIDENCE=1` is set. Evidence: `git status` was clean after a plain `pnpm test:e2e`. See [e2e output](evidence/p4-e2e.txt), 22 of 22 passed with the Gateway key set.

### P5. Native helper and paste at the cursor

- [x] Depends on: P4 and S1. P4 merged as #4. The S1 decision record selects the synthetic Command+V.
- [x] Files: `native/macos-helper/`, `src/main/platform/`, the build scripts. Also `src/shared/session.ts` and `src/main/dictation/`, because the delivered session carries the target, and `src/renderer/app/App.tsx` for onboarding.
- [x] Change: the Swift helper with a JSON lines protocol and two commands, `paste` and `settle`. The deliverer calls `settle`, saves the clipboard and calls `paste` with the text. The helper puts the text on the pasteboard through a lazy data provider and replies when the target first reads it, or with `read: false` after 1000 ms. The deliverer restores the previous clipboard 80 ms after a read. When the target never read the text, the dictation stays on the clipboard, and `settle` holds the next delivery until the target reads it or 5 s pass since its Command+V. The `paste` reply carries the `DeliveryTarget`, and the deliverer stores it on the delivered session. An onboarding screen requests the Accessibility permission. Evidence: `docs/evidence/p5-unit.txt`, `docs/evidence/p5-e2e.txt`, `docs/evidence/p5-onboarding.png`. Not done here: the history row. History storage arrives in P8, which must persist `target` from the delivered session.
- [x] Result: dictated text lands in the focused app. Evidence: `docs/evidence/p5-live-textedit.txt`.
- [x] Unit: the platform interface with a fake helper process. A helper crash restarts the helper once and then reports the error. Evidence: `src/main/platform/helper-process.test.ts`, tests `one crash restarts and resends the request and a successful reply resets the budget` and `a second crash rejects with the exit and the next paste starts a fresh helper`.
- [x] Live: focus TextEdit, dictate two chained sentences, and assert that the document holds both in spoken order. Evidence: `docs/evidence/p5-live-textedit.txt`. The provider answered the second recording first. The audio comes from the Chromium fake microphone and the transcripts from the local test provider. The paste and the document read are real.
- [x] Live: the clipboard content from before the dictation is back after the paste. Evidence: `Clipboard restored: true` in `docs/evidence/p5-live-textedit.txt`, and 20 of 20 runs in `docs/evidence/p5-perf-paste.txt`.
- [x] Live, added: a Chromium textarea whose main thread is busy for 0, 150, 300 or 600 ms when Command+V arrives receives the dictation, and the old clipboard comes back afterwards. Before the fix, the fixed 80 ms restore pasted the old clipboard in 15 of 20 runs, every busy run: `docs/evidence/p5-busy-paste-before.txt`. After it, 20 of 20 delivered the dictation: `docs/evidence/p5-busy-paste-after.txt`. `docs/evidence/p5-restore-delay.txt` does not cover busy targets, because idle TextEdit reads on key down.
- [x] Live, added: two dictations delivered back to back into a Chromium textarea that stays busy for 1500 ms, past the helper's 1000 ms read cap, both land in spoken order. Before `settle`, the second delivery replaced the first on the clipboard and the textarea held the second one twice, in 2 of 2 completed rounds: `docs/evidence/p5-chained-busy-paste-before.txt`. After it, 5 of 5 rounds held both in order: `docs/evidence/p5-chained-busy-paste-after.txt`. A target busy for more than 5 s is not covered.
- [x] Unit: the project rules extract the folder name from sample titles of VS Code, Cursor, and a terminal. An unknown app gives a null project. Evidence: `src/main/platform/project-rules.test.ts`. The sample titles come from the installed apps, in `docs/evidence/p5-project-titles.txt`.
- [x] Live: after a dictation into a Cursor window, the history row holds the Cursor bundle id and the workspace folder name. Proven in P8, in `docs/evidence/p8-live-history.txt`.
- [x] Perf: time from `ready` to the paste event. Fail above 100 ms. Evidence: 20 of 20 pastes, median 26.5 ms, slowest 46.9 ms, in `docs/evidence/p5-perf-paste.txt`. The slowest run is the first paste after launch. The helper's reply now waits for the target to read the text, so this interval ends at TextEdit's first read of the pasteboard, not at Command+V key up. Before that change the median was 25.4 ms and the slowest run 51.3 ms. A busy target extends the interval by its busy time, up to the 1000 ms cap.
- [x] Live, added: one helper process reports the app that is focused at each paste, after the focus moves between apps. Evidence: `docs/evidence/p5-live-target-switch.txt`.
- [ ] Waits for your review.

### P6. Hotkeys

- [x] Depends on: P5 and S2. The S2 decision record selects the active `CGEventTap`, and its rules 1 to 7 are the requirements for the helper. P5 is the base of this branch and its own review is still open.
- [x] Files: `native/macos-helper/`, `src/main/platform/`. Also `src/main/` and `src/main/dictation/` for the hotkey session and the recorder, `src/shared/` for the shortcut model, `src/preload/` for the IPC, `src/renderer/app/settings/` for the recorder card, `tests/e2e/`, `scripts/`, and `docs/evidence/`.
- [x] Change: key down and key up events from the helper, a toggle shortcut, a hold shortcut, and a shortcut recorder in settings. The tap runs on its own thread and the main thread runs the run loop that `paste` uses. Hotkeys travel as `{"event":"hotkey"}` lines. The helper process restores the hotkeys after a restart. Settings gain `hotkeys` and the app IPC gains `saveHotkeys` and `suspendHotkeys`. Evidence: `docs/evidence/p6-unit.txt`, `docs/evidence/p6-e2e.txt`, `docs/evidence/p6-build.txt`, `docs/evidence/p6-settings.png`.
- [ ] Result: Option+D toggles a recording. The hold shortcut records while you hold it. Proven with synthetic HID events through the real tap, the real app and a real TextEdit, in `docs/evidence/p6-live-hotkey.txt`. Open: a physical key press. To confirm, run `pnpm build`, launch the app, focus TextEdit, press Option+D, speak, press it again, then hold Right Option, speak, and release.
- [x] Unit: shortcut parsing and conflict detection between the two shortcuts. Evidence: `src/shared/hotkeys.test.ts`, tests `the recorder turns a key with modifiers into a sorted chord and ignores the side of the modifier`, `the recorder rejects a chord with no modifier and a key outside the table`, `a modifier pressed and released alone records that side of the key` and `identical shortcuts conflict and a modifier alone does not conflict with a chord that uses it`. The handler test `saving hotkeys stores them, rejects a conflict with its message, and suspending reaches the platform` is in `src/main/app-handlers.test.ts`.
- [x] Unit: a hold shorter than 200 ms cancels the session. Evidence: `src/main/capture-controller.test.ts`, test `a hold shorter than 200 ms cancels the session`. Related tests there: `the hold shortcut records while it is held and delivers on release`, `a hold cancel event cancels the session and its release changes nothing`, `a hold pressed during a toggle recording is ignored, and so is its release`.
- [x] Live: with no transcription model, either shortcut records nothing and shows the setup hint above the pill. Evidence: (c) in `docs/evidence/p6-live-hotkey.txt`, and the unit test `with no transcription model either shortcut records nothing and shows the setup notice`. Neither shortcut opens settings.
- [x] Live: in TextEdit, hold the shortcut, speak, release, and the text appears. TextEdit receives no stray character. Evidence: (a) and (b) in `docs/evidence/p6-live-hotkey.txt`. The key events are synthetic HID events, the audio comes from the Chromium fake microphone and the transcripts from the local test provider. The tap, the app, the paste and the document read are real. Also (d), a hold of 100 ms, and (e), the recorder suspending the tap.
- [x] Perf: time from key down to the `recording` state. Fail above 100 ms. Evidence: 20 of 20 presses, median 0.40 ms, slowest 2.09 ms, in `docs/evidence/p6-perf-hotkey.txt`. The interval starts at the CGEvent timestamp that the sender sets just before it posts the key down. It ends at the first publication of the `recording` state in main. It includes the tap callback, the helper writer queue, the pipe, parsing in main and the state machine. It excludes the keyboard scan before the HID event exists, the IPC to the pill, and the audio start. The cause of the slowest press was not profiled.
- [x] Unit, added: the helper process reports hotkey events, sends the desired hotkeys on every start, and restarts for hotkeys under the same budget. Evidence: `src/main/platform/helper-process.test.ts`, tests `hotkey events reach every listener, and an unsubscribed listener hears nothing`, `a crash with nothing pending restarts the helper and restores the hotkeys`, `a helper that dies right after acknowledging the hotkeys is not restarted in a loop` and `a helper that ran for ten seconds before it died earns another restart` and `a helper that dies during a hold cancels the hold before it restarts`. The budget resets after a paste reply or ten seconds of uptime, not after the hotkeys reply, so a helper that dies at once cannot loop.
- [x] E2E, added: the recorder rebinds both shortcuts, shows a conflict inline, cancels on Escape, and the saved shortcuts survive a reload. Evidence: `tests/e2e/hotkeys.spec.ts`, `docs/evidence/p6-settings.png`.
- [x] Live, added: the matching rules of the tap against a real TextEdit. Option+D with repeats, Option released before D, Right Option alone, Right Option plus a letter, a helper paste while Right Option is held, Toggle on a lone Left Command (Command+C does not toggle, a clean tap toggles on release), a repeat of a held Option+D that must not start Option+Shift+D, and a null config. Evidence: `docs/evidence/p6-live-helper.txt`. The tap ignores events that the helper posts itself, so the paste of one dictation does not cancel a hold that records the next. The script is sensitive to other keyboard activity on the machine. A stray modifier press from another source cancels a hold, so run it while nobody types.
- [x] Live, added: no swallow remains after the parent dies. Evidence: `docs/evidence/p6-live-helper.txt`. After the parent got SIGKILL the helper exited in 11 ms and Option+D typed `∂` again. SIGTERM ends the helper with code 0.
- [x] Live, added: the P5 live scripts still pass on the new helper, which no longer needs the run loop turn in `focusedTarget`. Evidence: `docs/evidence/p6-live-p5-regression.txt`.
- [ ] Live, added: the helper creates the tap by itself when Accessibility is granted after launch. The helper retries `CGEvent.tapCreate` every second. Open: this machine already grants Accessibility to the parent, so the retry path never ran. To confirm, start the app from a build that has no Accessibility grant, grant it in System Settings, and press Option+D without restarting.
- [ ] Waits for your review. This is milestone M1.

### P7. Media pause and resume

- [x] Depends on: P6 and S3. The implementation follows the S3 decision. The Electron main-process detector gate passed before implementation: `docs/evidence/p7-design-gate.txt`.
- [x] Files: `native/macos-helper/`, `src/main/platform/`, `src/main/media-control.ts`, capture lifecycle wiring, Settings IPC/preload/UI, tests, scripts and evidence.
- [x] Change: pause media on the first `recording` state and resume when no session records, after a 750 ms grace period. The default-on setting "Pause media while recording" stops new pauses when off; an existing pause still resumes. Evidence: `docs/evidence/p7-unit.txt`, `docs/evidence/p7-verify-app.txt`, `docs/evidence/p7-settings.png`.
- [x] Design: follow [the S3 decision record](decisions/s3-media-pause-resume.md). Main reads the playing state through async `osascript` with a 1 s timeout; the helper sends discrete MediaRemote pause/play commands. EOF and SIGTERM preserve the last command's 150 ms delivery window. Evidence: `docs/evidence/p7-design-gate.txt`, `docs/evidence/p7-live-media.txt`.
- [ ] Result: your video stops while you speak. Music playback is proven through the real helper and synthetic HID hotkeys in `docs/evidence/p7-live-media.txt`. Open: a physical key press while speaking over a video. To confirm, build and launch OpenYap, play a video, press Option+D, speak, press Option+D again, and confirm the video pauses during recording and resumes after about 750 ms.
- [x] Unit: two chained recordings produce one pause and one resume; nothing resumes if OpenYap paused nothing; late and older reads pause nothing; setting off prevents new pauses but held pauses resume; dispose resumes held pauses and drains pending sends. `src/main/media-control.test.ts` uses fake timers/platform with the real dictation state. Helper media requests, replies and errors are covered in `src/main/platform/helper-process.test.ts`; detector parse/error/timeout behavior is covered in `src/main/platform/media-playing.test.ts`. Evidence: `docs/evidence/p7-unit.txt`.
- [x] Live: the three S3 scenarios, driven through Option+D synthetic HID events and the real helper. Music playing pauses and resumes; nothing playing receives no media command; Music paused by the user stays paused and receives no command. Quit during a held pause resumes. Immediate EOF and SIGTERM after a play reply preserve delivery. Evidence: `docs/evidence/p7-live-media.txt`. Rerun: `node scripts/live-media.mjs`, with an existing Music track named `spike`, or `OPENYAP_MEDIA_TRACK=<track name>`.
- [ ] Perf: time from key down to silence is not measured. The proxy, key down to the helper pause reply, stays below 300 ms in 20/20 runs. Median 48.22 ms, range 42.74–89.32 ms, zero failures. Music independently reports paused after every reply. This does not measure acoustic silence, physical keyboard scan, or media delivery after the reply. Evidence and full interval definition: `docs/evidence/p7-perf-media.txt`. Rerun: `pnpm perf:media`, with the Music track precondition above. To measure true silence, record system output through loopback with a marker synchronized to the HID timestamp and measure that marker to the last audible output sample for at least 20 presses.
- [x] Checks: lint, typecheck, 210 unit tests, build and full e2e pass. The real Gateway test is skipped without a key. Evidence: `docs/evidence/p7-lint.txt`, `docs/evidence/p7-typecheck.txt`, `docs/evidence/p7-unit.txt`, `docs/evidence/p7-build.txt`, `docs/evidence/p7-e2e.txt`. The pipeline checker passes all nine properties across 5376 states. Its optional mutant run has the pre-existing stale `PillStaysUsable` variant from P6: `docs/evidence/p7-pipeline.txt`.
- [ ] Waits for your review.

### P8. Main window, tray, dictionary, prompt, and history

- [x] Depends on: P4.
- [x] Files: `src/main/windows/`, `src/main/storage/`, `src/renderer/app/`. Also `src/main/dictation/`, `src/main/history-actions.ts`, `src/main/secrets/`, `src/main/platform/project-rules.ts`, `src/shared/`, `src/preload/`, `resources/`, the two verify skills, tests, scripts, and evidence.
- [x] Change: the tray icon and menu, the main window with navigation, the full settings pages, the dictionary editor, the prompt editor, and a history page with retry for failed sessions. Closing the window hides it, and the app stays in the tray. Evidence: `docs/evidence/p8-e2e.txt`, `docs/evidence/p8-history.png`, `docs/evidence/p8-history-failed.png`, `docs/evidence/p8-dictionary.png`, `docs/evidence/p8-prompt.png`, `docs/evidence/p8-settings.png`.
- [x] Result: every setting in this plan has a control. Project rules are window title templates such as `* — {project} — Cursor`, and a user rule runs before the built-in rule. The pill position is set by dragging. Evidence: `tests/e2e/projects.spec.ts`, `tests/e2e/prompt.spec.ts`, `tests/e2e/dictionary.spec.ts`, and `src/main/platform/project-rules.test.ts`.
- [x] Unit: the settings schema rejects an invalid file and falls back to defaults. Evidence: `src/main/storage/settings.test.ts`, test `invalid settings fall back to defaults`. A hand-edited prompt or dictionary beyond the editor limits keeps every other setting.
- [x] Unit: the history repository returns sessions in reverse time order. Evidence: `src/main/storage/history.test.ts`. Other tests there cover rows interrupted by a quit, a corrupt file, and a damaged table behind an intact header.
- [x] The history row stores the `DeliveryTarget` of the delivered session. Live: after a dictation into a Cursor window, the history row holds the Cursor bundle id and the workspace folder name. Evidence: 3 of 3 runs in `docs/evidence/p8-live-history.txt`. Rerun: `node scripts/live-history.mjs`.
- [x] Live: change the cleanup prompt, dictate, and assert that the new prompt reached the provider. Evidence: `tests/e2e/prompt.spec.ts`, against the local provider server.
- [x] Force a transcription failure, then retry from history. The text appears in the row, nothing is pasted, and **Copy** takes it. Evidence: `tests/e2e/history.spec.ts`, also after a restart, and `docs/evidence/p8-history-recovered.png`. Decided in review: a retry no longer pastes, so the focus hand-back is gone.
- [x] History shows two retry cases. A session whose transcription failed can be transcribed and cleaned again from its audio. A session with a `cleanupError` can be cleaned again from its raw transcript, or transcribed and cleaned from zero. Neither pastes. A failed delivery keeps its text to copy. A dictation that OpenYap quit on during cleanup is retried from the transcript it already paid for. A failed retry shows the new reason and stays retryable, and a failed **Transcribe again** leaves the row as it was. Evidence: `src/main/history-actions.test.ts`, `tests/e2e/history.spec.ts`. The pipeline checker has no retry promises, because a retry does not enter the pipeline: 9 of 9 properties for 3 and for 4 dictations, and 10 of 10 broken variants caught, in `docs/evidence/p8-pipeline.txt`.
- [x] Perf: main window open time from the tray. Fail above 300 ms. Evidence: 20 of 20 opens, median 12.8 ms, slowest 34.5 ms, in `docs/evidence/p8-perf-main-window.txt`. The interval starts in the tray click handler and ends when the window is visible and a captured frame holds its content. The window is hidden between opens, not recreated. It excludes the menu bar click itself, and the run is in background mode, so it excludes the focus change. Rerun: `pnpm perf:main-window`.
- [x] History says when its file cannot be opened or was damaged. One unreadable row does not hide the others. Startup deletes only recordings that their own row released. Evidence: `src/main/storage/history.test.ts`, `tests/e2e/history.spec.ts`.
- [x] Losing Accessibility after the first setup keeps History and unsaved drafts, also after a restart. Evidence: `tests/e2e/onboarding.spec.ts`, `docs/evidence/p8-accessibility-lost.png`.
- [x] Window requests during loading and during the full-screen exit, and the quit order. Evidence: `src/main/windows/main.test.ts`, `src/preload/latest.test.ts`, `src/main/shutdown.test.ts`.
- [ ] A physical click on the menu bar icon. The tests click the menu items in the main process. To confirm, launch the app, click the icon, and choose **Start Dictation**, **Stop Dictation**, **History**, and **Settings…**.
- [x] Waits for your review. Merged in #21.

- [x] Bind each stored key to its provider and host. A key saved before P8 takes the binding of the model that uses it. The binding is encrypted with the key, so a file edited after that cannot move the key to another host. Evidence: `src/main/secrets/store.test.ts`. The test fails when the refusal is removed: `docs/evidence/p8-security-mutation.txt`.
- [x] Do not reject a recording at the silence gate when the level meter never ran. Evidence: `src/renderer/pill/capture.test.ts`, `src/renderer/pill/peak-meter.test.ts`.
- [x] Escape a dictated `</transcript>` in the cleanup prompt. The words stay unmodified, and the frame uses a tag that the text does not contain. Evidence: `src/main/providers/providers.test.ts`.
- [x] Keep memory consistent with disk when a settings write fails. Evidence: `src/main/storage/settings.test.ts`.

### P9. Usage records and analytics

- [x] Depends on: P8. P8 was merged in #21.
- [x] Files: `src/shared/{usage,usage.fixture,app-ipc}.ts`, `src/main/storage/{database,usage,usage-fixture}.ts`, `src/main/pipeline.ts`, `src/main/providers/{operations,usage,test-server}.ts`, `src/main/{capture,index,app-handlers}.ts`, `src/main/windows/tray{,-model}.ts`, `src/preload/app.ts`, `src/renderer/app/App.tsx`, `src/renderer/app/analytics/`, `src/renderer/app/components/ui/chart.tsx`, their unit tests, `tests/e2e/analytics.spec.ts`, `scripts/{measure-analytics,seed-analytics,register-typescript}.mjs`, `package.json`, `pnpm-lock.yaml`, this plan, and `docs/evidence/p9-*`.
- [x] Change: write one `UsageRecord` per successful provider call, including history retries. Port the pure functions and their tests from `openwhispr-proxy/dashboard/src/features/usage/domain/`. Build the dashboard: filters (text search, date range, kind, models, cost availability, ranges for cost, audio seconds and elapsed, record id), summary cards with sparklines, a timeline by day, week, month or year with cumulative cost, a comparison by model or kind, an activity calendar, speaking stats with median elapsed, a breakdown of words and dictations by app and by project, a request table, and a detail view with the text of one request. Evidence: `src/main/pipeline.test.ts`, `src/renderer/app/analytics/domain/`, `docs/evidence/p9-unit.txt`, and `docs/evidence/p9-analytics.png`.
- [x] Result: the analytics page reads actual recorded calls through a usage IPC view that carries each request's text and no window title, refreshes as requests complete and delivery targets arrive, and starts with 50 request rows. Evidence: `tests/e2e/analytics.spec.ts`, `docs/evidence/p9-e2e.txt`. Window titles are excluded by the query and strict schema, checked in `src/main/storage/usage.test.ts`.
- [x] Unit: 25 of the proxy's 26 dashboard tests are ported against `UsageRecord`, with the text, range and id filters restored. 10 more cover the word series, the app and project breakdown, the kind comparison, the active filter labels, rows without a session, and the storage shape. Evidence: `src/renderer/app/analytics/domain/{usage,activity,words}.test.ts`, `docs/evidence/p9-unit.txt`. The one proxy test not ported is listed in `docs/evidence/p9-report.txt`.
- [x] Unit: a record with a null cost counts as missing coverage and not as zero, in a storage round trip and in `summarize`. Evidence: `src/main/storage/usage.test.ts`, `src/renderer/app/analytics/domain/usage.test.ts`.
- [x] Unit: the record shape accepts proxy rows and a script moves them later. A row with a null session, null elapsed time, null tokens, a known cost and its text round trips through `record` and `list` and survives a restart. The summary, filters, timeline, word series and breakdown accept it. Evidence: `src/main/storage/usage.test.ts`, `src/renderer/app/analytics/domain/usage.test.ts`, `src/shared/usage.fixture.ts`.
- [x] e2e: two dictations with reported costs of $0.01 and $0.02 show $0.03; a third with no cost keeps that sum and reports 2 of 3 requests with cost. A cost range above $0.015 narrows the table to one request, and opening it shows its text. Restart preserves the result. A failed cleanup writes no record, and Clean again records its successful call. With 10,000 seeded records, a text search narrows the table to the 26 matching requests and opening one shows its text. Evidence: `tests/e2e/analytics.spec.ts`, `docs/evidence/p9-e2e.txt`, using the actual Gateway SDK against the local provider server.
- [ ] Live: dictate twice with a Gateway key. The dashboard total equals the sum of the two reported costs. No Gateway key was available in this run. Evidence: `docs/evidence/p9-live.txt`.
- [x] Perf: dashboard render time with 10,000 seeded records, each with about 50 words of text. Fail above 500 ms. All 20 runs passed, median 172.40 ms, slowest 222.10 ms. Medians: 72.75 ms for retrieval over IPC, 37.35 ms for calculations, 57.05 ms from the end of the calculations to the captured frame. The interval starts at the renderer sidebar link click and ends after data retrieval, calculations, React/Recharts rendering, two animation frames, and capturePage completion. It excludes startup, seeding, Settings load, physical pointer dispatch, and focus changes. The first 50 rows are mounted; the capture is the current viewport. Evidence and component timings: `docs/evidence/p9-perf-analytics.txt`, `docs/evidence/p9-perf-notes.txt`, `docs/evidence/p9-analytics.cpuprofile`. Rerun: `pnpm perf:analytics`.
- [x] Screenshot: seeded data in the built app, launched and driven with verify-openyap. Evidence: `docs/evidence/p9-analytics{,-charts,-breakdown,-search,-detail,-cumulative}.png`, `docs/evidence/p9-analytics.aria.txt`, `docs/evidence/p9-verify-actions.jsonl`.
- [x] Verification: lint, typecheck, unit tests, build, and the full e2e suite exit 0. The e2e suite passes 50 tests and skips the existing real-Gateway test because the key is absent. The dictation checker passes 9 properties over 5,376 states and catches all 10 broken variants. Evidence: `docs/evidence/p9-{lint,typecheck,unit,build,e2e,pipeline}.txt`.
- [x] The record shape accepts proxy rows and a script moves them later. There is no import button, no export and no import code. Evidence: the storage test `a row shaped like an old proxy row round trips with its null session, elapsed time and tokens` in `src/main/storage/usage.test.ts`.
- [ ] Waits for your review.

### P10. Visual design and animation pass

- [x] Depends on: P3 and P8. Evidence: both are on trunk.
- [x] Files: `src/renderer/`, plus the pill window sizing in `src/shared/pill.ts`, `src/main/windows/` and `src/main/capture.ts`, because the spring overshoots a window sized tightly to the capsule.
- [x] Change: run the Prototype playbook first with two or three pill animation variants behind one switcher. Then apply the chosen design to the pill, the page transitions, and the charts. Evidence: the prototype with three variants is kept in `docs/prototypes/p10-pill-animations.html`. The pick was a mix: variant A "Spring" for the pill and the page transitions of variant C "Wave" for the main window. Everything is CSS, with no Motion dependency. Charts are deferred to P9, because none exist yet.
- [x] Result: the black and gray design with the animations you picked. Evidence: the screenshots below.
- [x] Unit: not applicable beyond the existing render tests. Evidence: `pnpm test` passes 310 tests across 34 files, [unit output](evidence/p10-unit.txt). New tests cover the window size table in `src/shared/pill.test.ts` and the deferred shrink in `src/main/windows/position.test.ts`.
- [x] Live: screenshots of every pill state and every page, in the pull request. Evidence: `tests/e2e/p10-pill.spec.ts` and `tests/e2e/p10-pages.spec.ts` write them from the built app. Pill: [idle](evidence/p10-pill-idle.png), [disabled](evidence/p10-pill-disabled.png), [recording](evidence/p10-pill-recording.png), [transcribing](evidence/p10-pill-transcribing.png), [cleaning](evidence/p10-pill-cleaning.png), [pasting](evidence/p10-pill-pasting.png), [setup notice](evidence/p10-pill-setup-notice.png), [error collapsed](evidence/p10-pill-error-collapsed.png), [error expanded](evidence/p10-pill-error-expanded.png). Pages: [History](evidence/p10-history.png), [Dictionary](evidence/p10-dictionary.png), [Prompt](evidence/p10-prompt.png), [Settings](evidence/p10-settings.png). The full e2e run passes 56 tests with 1 skipped, [live output](evidence/p10-e2e.txt).
- [x] Perf: pill animation frame time during a recording. Fail below 60 frames per second. Evidence: `pnpm perf:pill-frames` on the built app with a visible pill on a 120 Hz display. Median frame 8.3 ms over 1579 frames of a whole dictation, the same as the idle baseline, so the display caps it. One long frame follows each start click, 83.5 ms in the saved run and 74.2 ms in a second run, which is 0.06 percent of frames against a 1 percent limit. No script ran in that frame and its cause was not profiled. See [frame runs](evidence/p10-perf-pill-frames.txt).
- [ ] Waits for your review.

- [x] Queue notices instead of keeping one slot, and keep a pending error when toggling. Evidence: `notices wait in arrival order and each gets a full lifetime as the head` and the six tests after it in `src/main/capture-controller.test.ts`.
- [x] Make long error text readable in an expandable popup, with no timeout while hovered. Evidence: `hover pauses the head and leaving gives it a fresh lifetime before the next notice` in `src/main/capture-controller.test.ts`, and the collapsed and expanded screenshots above.

### P11. Packaging and release

- [ ] Depends on: P1. Lands last.
- [ ] Files: `electron-builder.yml`, `.github/workflows/release.yml`, `resources/icon.icns` for the bundle icon in `electron-builder.yml`.
- [ ] Change: a signed and notarized dmg for Apple Silicon and Intel, the bundled helper binary, auto-update from GitHub Releases, and release-please.
- [ ] Result: a downloadable dmg.
- [ ] Unit: not applicable.
- [ ] Live: install the dmg on a clean user account, complete onboarding, and pass the five checks under "Goal and definition of done".
- [ ] Perf: packaged cold start time against the P1 baseline. Fail above twice the baseline.
- [ ] Needs an Apple Developer ID certificate. Without one, the dmg ships unsigned and Gatekeeper warns on first open.

- [ ] Refuse the Linux `basic_text` safeStorage backend.

## After 0.1

1. Notch presentation, on the path that S4 selects.
2. Windows adapter for `src/main/platform/`.
3. Linux adapter for `src/main/platform/`.
4. Meeting detection.

## How to run this plan with pstack

- Run one spike or one pull request per thread. Start the thread with `/pstack:poteto-mode` and the id, for example `P2 from docs/plan.md`.
- Spikes use the Prototype playbook. Pull requests use the Feature playbook.
- P2 and the `src/main/platform/` interface in P5 cross a function boundary that later work depends on. Run the `architect` skill for those two designs.
- Check a box only with evidence in the pull request: a test name, a screenshot, or a measured number.
- `~/Dev/openwhispr` is a reference for how another dictation app solves a problem, for example hotkeys, paste, or media control. Read it when a spike is stuck. Do not copy its code.
- When a spike picks its fallback, update the affected pull request section in this file before the pull request starts.

## Open product questions

These have defaults. The work proceeds on the default unless you change it. Both shortcuts are settings that the user can rebind. The table only fixes the values on first launch.

| Question | Default |
| --- | --- |
| License | MIT |
| Default toggle shortcut | Option+D |
| Default hold shortcut | Right Option held alone. Control+D ends input in every terminal, and Command+D is the bookmark shortcut in browsers. A global shortcut on either key breaks those apps. |
| Keep audio files after delivery | Keep until the user deletes the recording or its history row. No automatic expiry. |
| Store transcript text in history | Yes, on this machine only. |

Probe line. This branch is never merged.

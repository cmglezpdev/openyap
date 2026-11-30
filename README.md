# OpenYap

OpenYap is an open source dictation app for macOS. It turns speech into cleaned text and pastes it at the cursor.

Status: pre-0.1. Dictation, provider settings, hotkeys, history recovery, dictionary, cleanup prompt, project rules, and tray controls are implemented. See the [build plan](docs/plan.md).

Use macOS, Node.js 24, and pnpm 11.23.0. Development uses Electron 45, electron-vite 6, React 19, strict TypeScript, Tailwind 4, and shadcn/ui with a neutral dark theme.

Install dependencies and start the app:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Build the app into `out/`:

```sh
pnpm build
```

Icon sources live in `resources/icon.svg` and `resources/tray.svg`. Run `pnpm icons` on macOS to regenerate the app PNG/ICNS and the 16/32 px tray template PNGs.

Run the checks in order. The Electron test and startup measurement launch the built app, so build before running them:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm perf:cold-start
pnpm perf:main-window
```

`pnpm test:e2e` runs the app in the background: no Dock icon, no focus change, and both windows invisible and click-through. Set `OPENYAP_E2E_VISIBLE=1` to watch the windows. CI sets it, so the focus check runs there.

The Electron test saves a screenshot under `test-results/`. It uses the installed Electron binary and needs no separate Playwright browser download.

The startup script measures wall time from process spawn to the first window's `ready-to-show` event. It runs 10 times by default. Use `pnpm perf:cold-start 20` for 20 runs. Any failed run or a median above 1500 ms fails the command. Each run starts a new process with normal OS caches.

The main window has History, Dictionary, Prompt, and Settings pages. History turns a failed dictation into text that you copy, and can clean or transcribe a cleanup failure again. It never pastes. Dictionary saves words for cleanup immediately; Prompt keeps edits until Save. Settings includes provider models, hotkeys, recording sounds, media pause, and project title rules. Closing the window keeps OpenYap in the tray and preserves page drafts.

The [verification feature map](.agents/skills/verify-openyap/features/README.md) lists user paths and commands for each feature. `pnpm perf:main-window` measures 20 tray opens in invisible background mode, through visible content and a painted capture. Every open must finish within 300 ms.

Source lives in `src/main/`, `src/preload/`, `src/renderer/app/`, and `src/shared/`. Separate typed preload APIs connect the main window and pill to the main process. Linting, typechecking, and test discovery exclude the throwaway `spikes/` directory.

Licensed under the [MIT license](LICENSE).

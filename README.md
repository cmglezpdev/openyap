# OpenYap

OpenYap is an open source dictation app for macOS. It turns speech into cleaned text and pastes it at the cursor.

Status: pre-0.1. Dictation, provider settings, hotkeys, history recovery, dictionary, cleanup prompt, project rules, and tray controls are implemented. See the [build plan](docs/plan.md).

## Install

On a Mac with Apple Silicon, run this in Terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/cmglezpdev/openyap/main/install.sh | sh
```

The script downloads the latest signed release, installs it in `/Applications`, and opens it. Run the same command to upgrade. It quits every running copy before replacing it.

OpenYap is self-signed and is not notarized by Apple. The script uses `curl`, which does not quarantine downloads, so the installed app opens without the Gatekeeper warning shown for browser downloads. See [releases and installation](docs/release.md) for version and install-folder options.

## Privacy

OpenYap shares anonymous counts of requests, words, audio time, and cost, grouped by provider and model. It never sends your text or target apps through telemetry. OpenYap also sends one daily ping with its version and sharing state, even when sharing is off. The ping and the usage counts share one random install ID, which says nothing about you or your Mac. Turn usage sharing off or see the pending JSON in Settings → About. See the [telemetry decision](docs/decisions/s6-telemetry.md) for the full field list and retention rules.

## Develop

Use macOS, Node.js 26 (the version in `.node-version`), and pnpm 12 (the version in `packageManager`). Development uses Electron 45, electron-vite 6, React 19, strict TypeScript, Tailwind 4, and shadcn/ui with a neutral dark theme.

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

## Code style

`pnpm lint` checks these rules and `pnpm format` applies them.

- Import through aliases: `@/` is the app window (`src/renderer/app`), `@renderer/` is the rest of the renderer (the pill and the sounds), `@shared/` is `src/shared`, and `@main/` is `src/main`. Same-folder `./x` imports are fine. The linter rejects `../` imports in `src` and `tests`, `@/` and `@renderer/` outside the renderer, and `@main/` outside main and the tests.
- Prettier owns line wrapping (`.prettierrc.json`, width 100).
- The linter requires a blank line after the imports, after declarations and `if` statements, before `return`, and around functions, multi-line blocks, multi-line expression statements and exports. Consecutive one-line declarations, and consecutive `if` guards, may stay together.
- `components/ui` and Markdown files are outside Prettier and the blank-line rules.

`pnpm test:e2e` runs the app in the background: no Dock icon, no focus change, and both windows invisible and click-through. Set `OPENYAP_E2E_VISIBLE=1` to watch the windows. CI runs it in the background too, and skips it when a change touches only Markdown, `docs/`, skills, scripts or unit tests.

The Electron suite holds only what the running app alone can prove: it starts, its Content Security Policy and permission handlers hold, a first run reaches a delivered dictation, two overlapping dictations both arrive, a failed dictation survives a restart, and the native helper speaks its protocol. Test everything else with `pnpm test`, without launching the app.

The Electron suite uses the installed Electron binary and needs no separate Playwright browser download.

The startup script measures wall time from process spawn to the first window's `ready-to-show` event. It runs 10 times by default. Use `pnpm perf:cold-start 20` for 20 runs. Any failed run or a median above 1500 ms fails the command. Each run starts a new process with normal OS caches.

The main window has History, Analytics, Dictionary, Speech to text, Cleanup, API keys, and Settings pages. History turns a failed dictation into text that you copy, and can clean or transcribe a cleanup failure again. It never pastes. Dictionary saves words for cleanup immediately. Speech to text and Cleanup each choose a key and a model, and a choice saves at once. To set up dictation, open Speech to text, add a key for Vercel AI Gateway or for an OpenAI-compatible server, and choose a model. Without a cleanup model, OpenYap pastes the raw transcript. Cleanup also edits the prompt, keeps its edits until Save, and tests it on a text or on a dictation. API keys names, renames, replaces, and deletes keys. Settings includes the background, hotkeys, recording sounds, media pause, and project title rules. Closing the window keeps OpenYap in the tray and preserves page drafts.

The [verification feature map](.agents/skills/verify-openyap/features/README.md) lists user paths and commands for each feature. `pnpm perf:main-window` measures 20 tray opens in invisible background mode, through visible content and a painted capture. Every open must finish within 300 ms.

Source lives in `src/main/`, `src/preload/`, `src/renderer/app/`, and `src/shared/`. Separate typed preload APIs connect the main window and pill to the main process. Linting, typechecking, and test discovery exclude the throwaway `spikes/` directory.

Licensed under the [MIT license](LICENSE).

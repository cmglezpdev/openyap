# OpenYap

OpenYap is an open source dictation app for macOS. The planned workflow turns speech into cleaned text and pastes it at the cursor.

Status: pre-0.1. The scaffold opens an empty dark Electron window. Dictation is not implemented yet. See the [build plan](docs/plan.md).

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

The app icon source lives in `resources/icon.svg`. After editing it, run `pnpm icons` on macOS to regenerate `resources/icon.png` and `resources/icon.icns`.

Run the checks in order. The Electron test and startup measurement launch the built app, so build before running them:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm perf:cold-start
```

`pnpm test:e2e` runs the app in the background: no Dock icon, no focus change, and both windows invisible and click-through. Set `OPENYAP_E2E_VISIBLE=1` to watch the windows. CI sets it, so the focus check runs there.

The Electron test saves a screenshot under `test-results/`. It uses the installed Electron binary and needs no separate Playwright browser download.

The startup script measures wall time from process spawn to the first window's `ready-to-show` event. It runs 10 times by default. Use `pnpm perf:cold-start 20` for 20 runs. Any failed run or a median above 1500 ms fails the command. Each run starts a new process with normal OS caches.

Source lives in `src/main/`, `src/preload/`, `src/renderer/app/`, and `src/shared/`. The preload exposes no API. Linting, typechecking, and test discovery exclude the throwaway `spikes/` directory.

Licensed under the [MIT license](LICENSE).

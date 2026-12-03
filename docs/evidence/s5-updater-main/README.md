# Main-process updater verification

Date: 2026-12-02, macOS arm64. Base: `d95750a`. Scope: CMG-16 step 4. No renderer UI changed.

## Contract

`Release` and `UpdateState` are inferred from strict Zod schemas in `src/shared/update.ts`.

```ts
type Release = { version: string; notes: { title: string; items: string[] }[] }
type UpdateState =
  | { kind: 'unsupported'; reason: 'development' | 'read-only-location' }
  | { kind: 'idle'; checkedAt: number | null }
  | { kind: 'checking' }
  | { kind: 'available'; release: Release }
  | { kind: 'downloading'; release: Release; received: number; total: number }
  | { kind: 'waiting'; release: Release; stage: 'download' | 'install' }
  | { kind: 'installing'; release: Release }
  | { kind: 'error'; message: string; retry: 'check' }
  | { kind: 'error'; message: string; retry: 'download'; release: Release }
```

No state names were added or removed. `waiting.stage` distinguishes a deferred download from a downloaded update awaiting an idle dictation. A download error retains `release` so retry does not depend on hidden adapter state.

The app bridge exposes `getUpdate()` returning `{ state, version }`, `checkForUpdate()`, `installUpdate()`, and `onUpdate(listener)`. Requests use the existing `{ ok, value }` or `{ ok, error }` reply. Intents acknowledge immediately. Their results arrive through `onUpdate`.

The reducer receives check results, install intents with dictation activity, byte progress, Squirrel validation results, idle dictation notifications, and failures. It performs no effects.

The adapter checks on dashboard opening, at most once per ten minutes. Manual checks bypass that interval, with concurrent checks ignored. There is no periodic polling timer.

`autoDownload` and `autoInstallOnAppQuit` are false. `disableDifferentialDownload` is true. `OPENYAP_UPDATE_FEED` accepts an HTTP or HTTPS generic feed. Invalid overrides produce a retryable check error without falling back to the public feed.

The adapter treats recording, transcription, cleanup, ready delivery, and delivery as busy. It waits before download and checks again after signature validation. The existing `before-quit` path drains dictation, flushes history, closes the database, and flushes settings before `quitAndInstall()`. The main window permits closure on Electron's native `before-quit-for-update` event.

With `autoInstallOnAppQuit=false`, electron-updater's `update-downloaded` event precedes Squirrel signature validation. The adapter starts native validation after downloading and waits for Electron's native `update-downloaded` before shutting down.

## Files

| Files | Change |
| --- | --- |
| `src/shared/update.ts` | Release and update-state schemas and inferred types |
| `src/main/update-reducer.ts` and its test | Pure transitions and plain-text notes parsing |
| `src/main/updater.ts` and its test | electron-updater, Squirrel validation, feed, throttle, dictation activity, and install effects |
| `src/main/index.ts`, `src/main/capture.ts` | Composition and shutdown handoff |
| `src/main/windows/main.ts` and its test | Dashboard notification and native update closure |
| `src/shared/app-ipc.ts`, `src/main/app-handlers.ts` | Initial state, version, and update intents |
| `src/main/app-handlers.test.ts`, `src/main/app-history.test.ts` | Handler fixtures and update IPC assertions |
| `src/preload/app.ts` and its test | Requests and update subscription |
| `scripts/verify-updater.mjs` | Packaged proof with temporary output wrapper and scratch-process cleanup |
| `docs/evidence/s5-updater-main/` | Results, state traces, logs, and this report |

## Checks

| Command | Final result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Exit 0, locked dependencies installed, lockfile unchanged |
| `pnpm build` | Exit 0, Swift helper and Electron production output built |
| `pnpm lint` | Exit 0, Oxlint passed, all files use Prettier style |
| `pnpm typecheck` | Exit 0, `tsc --noEmit` |
| `pnpm test` | Exit 0, 55 files and 513 tests passed |
| `node scripts/verify-updater.mjs /private/tmp/openyap-update-proof accept` | Exit 0, installed and relaunched 0.0.2 |
| `node scripts/verify-updater.mjs /private/tmp/openyap-update-proof reject` | Exit 0, rejected 0.0.3 and stayed on 0.0.2 |

Final command output is in [checks.log](checks.log). The suite prints an existing Vite CommonJS configuration warning. The first sandboxed full suite could not bind localhost. The successful full runs had localhost access. The Swift build also required access to compiler caches outside the workspace.

Unit tests cover no-update, available, and failed checks, overlapping manual checks, throttle boundaries, progress, retry, invalid feeds, development and read-only locations, translocation detection, recording and processing waits, new recordings during download, native validation failures, window closure, IPC validation, and preload subscriptions.

## Packaged builds

The scratch install was `/private/tmp/openyap-update-proof/install/OpenYap.app`. Nothing was installed into `/Applications`. The existing signing files at `~/.config/openyap-signing` were read only. Packaging used the repository's signing hook.

These commands generated each build:

```sh
pnpm build
node scripts/verify-updater.mjs /private/tmp/openyap-update-proof prepare
pnpm exec electron-builder --mac zip --publish never -c.extraMetadata.version=0.0.1 -c.releaseInfo.releaseNotesFile=/private/tmp/openyap-update-proof/notes.txt
ditto dist/mac-arm64/OpenYap.app /private/tmp/openyap-update-proof/install/OpenYap.app
pnpm exec electron-builder --mac zip --publish never -c.extraMetadata.version=0.0.2 -c.releaseInfo.releaseNotesFile=/private/tmp/openyap-update-proof/notes.txt
cp dist/OpenYap-0.0.2-arm64.zip dist/latest-mac.yml /private/tmp/openyap-update-proof/feed/
node scripts/verify-updater.mjs /private/tmp/openyap-update-proof accept
scripts/create-signing-cert.sh /private/tmp/openyap-update-proof/other-signing
OPENYAP_SIGNING_DIR=/private/tmp/openyap-update-proof/other-signing pnpm exec electron-builder --mac zip --publish never -c.extraMetadata.version=0.0.3 -c.releaseInfo.releaseNotesFile=/private/tmp/openyap-update-proof/notes.txt
cp dist/OpenYap-0.0.3-arm64.zip dist/latest-mac.yml /private/tmp/openyap-update-proof/feed/
node scripts/verify-updater.mjs /private/tmp/openyap-update-proof reject
pnpm build
```

The notes file contained:

```text
### Features
* Install updates from the dashboard.
### Fixes
* Flush history before restarting.
```

The proof script serves the feed on a random localhost port and sets `OPENYAP_UPDATE_FEED`. It drives the real preload requests through Playwright. No source hook was added. It clears the two updater caches before each run and terminates only processes whose executable is in this scratch install.

Squirrel drops the original launch arguments and environment on relaunch. `prepare` temporarily prefixes the generated `out/main/index.js` before signing. That wrapper preserves background mode, muted audio, clipboard-only platform, a local feed, and scratch user data on relaunch. It records the runtime version and window opacity. It changes no updater logic. The final `pnpm build` removes the wrapper.

An earlier run with unwrapped production output successfully installed 0.0.2, but its proof driver failed cleanup. That first Squirrel relaunch used default user data and lacked background mode. Only that scratch process was terminated. The recorded final acceptance run repeated the update with isolation preserved and cleanup passing.

## Accepted update

[Accepted result](accepted.json), [state sequence](accepted-states.jsonl), and [app log](accepted-app.log).

The dashboard automatically found 0.0.2. A manual check then emitted `checking` and `available`. Install emitted `downloading`, full byte progress, and `installing`. The notes arrived as the two expected plain-text sections.

The bundle version changed from 0.0.1 to 0.0.2. A new process ran from the scratch install. Its own runtime log reported 0.0.2 and scratch user data. Both relaunched windows had opacity 0 and were unfocused.

The signing requirement was:

```text
identifier "io.github.cmglezpdev.openyap" and certificate leaf = H"6fceacb4927882e6ecd31ae4bc77a19ecec5c5ab"
```

## Rejected update

[Rejected result](rejected.json), [state sequence](rejected-states.jsonl), and [app log](rejected-app.log).

The second certificate's leaf hash was `9990f6f10678cd1acf52af3aab8a41e697e50145`. Both `codesign -d -r-` outputs confirmed different designated requirements.

The 0.0.2 process found and downloaded 0.0.3. Squirrel returned:

```text
Code signature at URL file:///Users/cmglezpdev/Library/Caches/io.github.cmglezpdev.openyap.ShipIt/update.67YAf15/OpenYap.app/ did not pass validation: code failed to satisfy specified code requirement(s)
```

The final state was `error` with `retry: 'download'` and the 0.0.3 release. No `installing` state occurred. The bundle and the still-running app both reported 0.0.2.

## Limits

The packaged proof covers local HTTP feeds, signed replacement in a writable scratch folder, restart, parsed notes, and signature rejection. Dictation waiting uses the real dictation state machine in unit tests with controlled provider promises. It was not driven with microphone input in the packaged app.

The public GitHub feed, replacement in `/Applications`, actual App Translocation, and permission persistence across an update remain unverified. The proof uses a fake microphone, muted audio, and the clipboard-only platform. It does not cover real paste, global hotkeys, a real provider, or renderer UI.

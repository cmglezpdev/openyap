# S5. Updater

Date: 2026-12-02. Status: decided.

## Decision

Use electron-updater 6.8.11 with the generic provider. The feed is `https://github.com/cmglezpdev/openyap/releases/latest/download`, so the app reads `latest-mac.yml` from the newest published release and never calls the GitHub API.

Squirrel.Mac, which electron-updater drives, accepts an update signed with our self-signed certificate and rejects one signed with any other certificate. We do not need our own download, unpack, signature check or swap.

Three things the updater must do:

- Before `quitAndInstall()`, run the normal shutdown path (history flush, database close, settings flush). Then let every window close. Electron's `quitAndInstall()` closes all windows and installs only after the last one is gone. The main window cancels its `close` event to hide in the tray, so without help the app never quits. Listen for `before-quit-for-update` on Electron's own `autoUpdater` (not electron-updater's object, which never emits it) and let the windows close from there.
- Set `disableDifferentialDownload = true`. The differential download looks for the old version's blockmap in the newest release, finds nothing, and falls back to a full download after an error in the log.
- Publish `OpenYap-<version>-arm64.zip` and `latest-mac.yml` in every release. electron-builder writes `latest-mac.yml` when a `publish` provider is set.

## Question

Squirrel.Mac checks that a downloaded update satisfies the designated requirement of the running app. Our requirement names a self-signed certificate that macOS does not trust. Does Squirrel accept it, and does it still reject an update from someone else?

## Method

A temporary block in `src/main/index.ts` ran only when `OPENYAP_SPIKE_FEED` was set. It pointed electron-updater at a local feed, downloaded the update, and called `quitAndInstall()`, logging every event to a file.

1. Built 0.0.1 and copied it to a folder in the scratchpad.
2. Built 0.0.2 and served its zip and `latest-mac.yml` with `python3 -m http.server`.
3. Started 0.0.1 in background mode with its own `--user-data-dir`.
4. Built 0.0.3 with a second certificate from `scripts/create-signing-cert.sh`, served it, and started the installed 0.0.2.

## Results

| Run | What happened |
| --- | --- |
| 0.0.1 → 0.0.2, plain `quitAndInstall()` | Downloaded and accepted by Squirrel. The app never quit, because the main window cancelled its `close`. ShipIt waited for the app to exit. |
| Same, app killed with `kill -9` | ShipIt installed 0.0.2 on exit. It did not relaunch the app. |
| 0.0.1 → 0.0.2, windows destroyed on `before-quit-for-update` | `before-quit`, `will-quit`, `quit`, then ShipIt installed 0.0.2 and relaunched it. The bundle at the install path read 0.0.2, and the relaunched process ran from it. |
| 0.0.2 → 0.0.3 signed with another certificate | Squirrel refused it: `Code signature … did not pass validation: code failed to satisfy specified code requirement(s)`. The app stayed on 0.0.2. |

Squirrel validates the update against the running app's designated requirement, `identifier "io.github.cmglezpdev.openyap" and certificate leaf = H"6fce…"`. Only a build signed with our certificate satisfies it.

`curl -sIL https://github.com/<owner>/<repo>/releases/latest/download/<file>` returns a 302 to the newest published release's asset. Draft releases are skipped, so a release becomes visible to the updater only when the workflow publishes it.

## What the spike did not test

- An app in `/Applications`. The spike installed into a folder the user owns. `/Applications/OpenYap.app` is owned by the user who copied it, so ShipIt should write it the same way. The end-to-end check in CMG-16 covers this.
- Whether Microphone and Accessibility survive the swap. The designated requirement does not change, so they should. The manual check in CMG-15 covers this.
- The GitHub feed itself. No OpenYap release exists yet.

## Run the spike again

Add a block like the one above to `src/main/index.ts`, then:

```sh
pnpm build
pnpm exec electron-builder --mac zip -c.extraMetadata.version=0.0.1 -c.publish.provider=generic -c.publish.url=http://127.0.0.1:8765
ditto dist/mac-arm64/OpenYap.app "$SPIKE/install/OpenYap.app"
pnpm exec electron-builder --mac zip -c.extraMetadata.version=0.0.2 -c.publish.provider=generic -c.publish.url=http://127.0.0.1:8765
cp dist/OpenYap-0.0.2-arm64.zip dist/latest-mac.yml "$SPIKE/feed/"
(cd "$SPIKE/feed" && python3 -m http.server 8765 --bind 127.0.0.1) &
OPENYAP_BACKGROUND=1 OPENYAP_SPIKE_FEED=http://127.0.0.1:8765 OPENYAP_SPIKE_LOG="$SPIKE/spike.log" \
  "$SPIKE/install/OpenYap.app/Contents/MacOS/OpenYap" --user-data-dir="$SPIKE/userdata"
```

Clear `~/Library/Caches/io.github.cmglezpdev.openyap.ShipIt` and `~/Library/Caches/openyap-updater` between runs.

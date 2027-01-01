# Updates

A development build shows no sidebar update button and disables the check in About. `$C set-update --file <json>` puts the window in any other state: the file holds one `updateStateSchema` value from `src/shared/update.ts`. For a real changelog, use the line that `node scripts/release-notes.mjs --changelog 0.8.3` prints, without its `changelog: ` prefix.

- `set-update` is a stand-in updater. It proves the controls and messages, not a feed, a download, the wait for a dictation or a restart.
- About keeps the name `Check for updates` while it checks. `Checking for updates` is the name of the sidebar button.
- The popover opens on hover or focus of `OpenYap updates`. Do not click it: a click starts a check, and the stand-in stays in `checking`. It sometimes needs a second Escape to close.
- Its links open the browser. Do not click them.
- Check that the popover stays reachable by pointer and by Tab while a hidden sidebar peeks.

## Real updater

Run this after a change to the updater, the signing or the release files. It builds 0.0.1, 0.0.2, and a 0.0.3 signed with another certificate in `dist/`, copies them to a scratch folder, then checks that the app installs 0.0.2 from a local feed and refuses 0.0.3. Nothing goes into `/Applications`, but each check deletes the installed app's update caches in `~/Library/Caches`. Delete `$D/other-signing` before a second run. The closing `pnpm build` removes the wrapper that `prepare` adds.

```sh
D=/private/tmp/openyap-update-proof
mkdir -p "$D/feed"
printf '## 0.0.2 (2026-12-17)\n\n### Features\n\n* Install updates from the dashboard.\n\n### Fixes\n\n* Flush history before restarting.\n' > "$D/CHANGELOG.md"
node scripts/release-notes.mjs 0.0.2 "$D/CHANGELOG.md" > "$D/notes.txt"
pnpm build
node scripts/verify-updater.mjs "$D" prepare
pnpm exec electron-builder --mac zip --publish never -c.extraMetadata.version=0.0.1 -c.releaseInfo.releaseNotesFile="$D/notes.txt"
ditto dist/mac-arm64/OpenYap.app "$D/install/OpenYap.app"
pnpm exec electron-builder --mac zip --publish never -c.extraMetadata.version=0.0.2 -c.releaseInfo.releaseNotesFile="$D/notes.txt"
cp dist/OpenYap-0.0.2-arm64.zip dist/latest-mac.yml "$D/feed/"
node scripts/release-notes.mjs --changelog 0.0.2 "$D/CHANGELOG.md" >> "$D/feed/latest-mac.yml"
node scripts/verify-updater.mjs "$D" accept
scripts/create-signing-cert.sh "$D/other-signing"
OPENYAP_SIGNING_DIR="$D/other-signing" pnpm exec electron-builder --mac zip --publish never -c.extraMetadata.version=0.0.3 -c.releaseInfo.releaseNotesFile="$D/notes.txt"
cp dist/OpenYap-0.0.3-arm64.zip dist/latest-mac.yml "$D/feed/"
node scripts/verify-updater.mjs "$D" reject
pnpm build
```

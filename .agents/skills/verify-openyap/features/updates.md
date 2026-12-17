# Updates

The sidebar update button lets a user check for a release, read its changelog, install it, follow download progress, and retry an error. The About page, opened from Settings, shows the installed version, the update status, and another check control. Development builds explain why updates are off.

## Sub-features

- `updates-development` hides the sidebar update button and disables the About check in a development build.
- `updates-check` starts a check from the sidebar or About and disables the controls while checking.
- `updates-changelog` shows the available version, installed version, release notes, and install button on hover. A user several releases behind sees one collapsible row per release, the newest open.
- `updates-install` shows downloading, byte progress, waiting for a dictation before download or restart, and restarting.
- `updates-retry` retries a failed check or download from the error popover.
- `updates-peek` keeps the changelog and install control reachable by pointer and keyboard with the sidebar hidden and peeking.

## How to get to it (user POV)

- Choose Settings in the sidebar, then About OpenYap and Check for updates.
- Click the update button beside Settings to check. Hover or focus it to read the changelog or error, then choose Update and restart or Try again.
- When the sidebar is hidden, hover its left edge or Tab from Sidebar into navigation to reveal the update button.

## Driving it with control-openyap

Preconditions:

- Use a fresh background `$C launch --instance updates`, then `$C doctor --instance updates`, `$C configure-models --instance updates`, and `$C click --role link --name Settings --instance updates`. Do not record a dictation for this recipe.
- Create the fixture files below from the repository root. Each file is an UpdateState JSON document passed to `set-update`; `release` has the same version and notes throughout. `available-behind` offers 0.8.3 with the real 0.8.3 and 0.8.2 notes, which `scripts/release-notes.mjs` reads from CHANGELOG.md.

```sh
python3 - <<'PY'
import json
import subprocess
from pathlib import Path
p = Path('/tmp/openyap-updates')
p.mkdir(exist_ok=True)
r = {'version': '0.1.1', 'changelog': [{'version': '0.1.1', 'date': '2026-12-17', 'sections': [{'title': 'Features', 'items': ['Check for updates from the sidebar']}]}]}
line = subprocess.run(['node', 'scripts/release-notes.mjs', '--changelog', '0.8.3'], capture_output=True, text=True, check=True).stdout
behind = {'version': '0.8.3', 'changelog': json.loads(line.removeprefix('changelog: '))[:2]}
states = {
    'development': {'kind': 'unsupported', 'reason': 'development'},
    'idle': {'kind': 'idle', 'checkedAt': None},
    'available': {'kind': 'available', 'release': r},
    'available-behind': {'kind': 'available', 'release': behind},
    'progress': {'kind': 'downloading', 'release': r, 'received': 42000000, 'total': 115000000},
    'wait-download': {'kind': 'waiting', 'release': r, 'stage': 'download'},
    'wait-install': {'kind': 'waiting', 'release': r, 'stage': 'install'},
    'installing': {'kind': 'installing', 'release': r},
    'error-check': {'kind': 'error', 'retry': 'check', 'message': 'Could not reach github.com.'},
    'error-download': {'kind': 'error', 'retry': 'download', 'release': r, 'message': 'The connection to github.com was lost.'},
}
for name, state in states.items():
    (p / f'{name}.json').write_text(json.dumps(state))
PY
```

- **Development.** Open Settings, then `$C click --role link --name "About OpenYap" --loose --instance updates`. `$C snapshot --section "About OpenYap" --path updates/development.aria.txt --instance updates` shows the installed version, `Check for updates` disabled, and `Updates are off in development builds.` `$C wait --section "About OpenYap" --role button --name "Check for updates" --disabled --instance updates` passes. `$C count --css '[data-slot="sidebar-footer"] button[aria-label="Check for updates"]' --instance updates` and `$C count --role button --name "OpenYap updates" --instance updates` both return `0`. Capture `$C screenshot --path updates/development.png --full-page --instance updates`. `$C set-update --file /tmp/openyap-updates/development.json --instance updates` also accepts the development state.
- **Sidebar check.** `$C set-update --file /tmp/openyap-updates/idle.json --instance updates`, then `$C hover --css '[data-slot="sidebar-footer"] button[aria-label="Check for updates"]' --instance updates` shows `Check for updates · Not checked yet` in `$C snapshot --instance updates`. Click that same control with `$C click --css '[data-slot="sidebar-footer"] button[aria-label="Check for updates"]' --instance updates`. `$C wait --role button --name "Checking for updates" --attr-is aria-disabled=true --instance updates` and `$C wait --section "About OpenYap" --role button --name "Check for updates" --disabled --instance updates` pass. Capture `$C screenshot --path updates/checking.png --full-page --instance updates` and `$C snapshot --section "About OpenYap" --path updates/checking.aria.txt --instance updates`.
- **About check.** Restore idle with `$C set-update --file /tmp/openyap-updates/idle.json --instance updates`, then `$C click --section "About OpenYap" --role button --name "Check for updates" --instance updates`. `$C wait --role button --name "Checking for updates" --attr-is aria-disabled=true --instance updates` passes again.
- **Available changelog.** `$C set-update --file /tmp/openyap-updates/available.json --instance updates`, then `$C hover --role button --name "OpenYap updates" --instance updates`. `$C wait --role dialog --has-text "OpenYap 0.1.1 is available" --instance updates` passes. `$C snapshot --role dialog --path updates/available.aria.txt --instance updates` shows `You have` with the installed version, Features, `Check for updates from the sidebar`, and `Update and restart`. Capture `$C screenshot --path updates/available.png --instance updates`.
- **Releases behind.** `$C set-update --file /tmp/openyap-updates/available-behind.json --instance updates`, then `$C hover --role button --name "OpenYap updates" --instance updates`. `$C wait --role dialog --has-text "You have 0.1.0 · 2 releases behind" --instance updates` passes. The dialog has two rows: `$C wait --role button --name "0.8.3" --loose --attr-is aria-expanded=true --instance updates` and `$C wait --role button --name "0.8.2" --loose --attr-is aria-expanded=false --instance updates` pass, and the 0.8.2 row reads `16 fixes` and `Dec 17`. `$C count --role button --name "11 more fixes" --instance updates` returns `0` while 0.8.2 is closed. Capture `$C snapshot --role dialog --path updates/behind.aria.txt --instance updates` and `$C screenshot --path updates/behind.png --instance updates`. `$C click --role button --name "0.8.2" --loose --instance updates` opens the row: the `0.8.2` wait with `aria-expanded=true` passes, and `$C wait --role button --name "11 more fixes" --instance updates` passes. Capture `$C snapshot --role dialog --path updates/behind-open.aria.txt --instance updates` and `$C screenshot --path updates/behind-open.png --instance updates`. Do not click the link: it opens the release page in the browser.
- **Install and progress.** `$C hover --role button --name "Update and restart" --instance updates` keeps the popover reachable. `$C click --role button --name "Update and restart" --instance updates` makes `$C wait --role dialog --has-text Downloading --instance updates` and `$C wait --role button --name "Update and restart" --disabled --instance updates` pass. Run `$C set-update --file /tmp/openyap-updates/progress.json --instance updates`; `$C wait --role dialog --has-text "42 of 115 MB" --instance updates` passes and `$C attr --role progressbar --name "Update download" --attr aria-valuenow --instance updates` returns `36.52173913043478`. Capture `$C snapshot --role dialog --path updates/progress.aria.txt --instance updates` and `$C screenshot --path updates/progress.png --instance updates`.
- **Wait before download.** `$C set-update --file /tmp/openyap-updates/wait-download.json --instance updates`, then `$C wait --role dialog --has-text "OpenYap downloads the update when your dictation finishes." --instance updates`. Capture `$C snapshot --role dialog --path updates/wait-download.aria.txt --instance updates` and `$C screenshot --path updates/wait-download.png --instance updates`; the install button is disabled.
- **Wait before restart.** `$C set-update --file /tmp/openyap-updates/wait-install.json --instance updates`, then `$C wait --role dialog --has-text "OpenYap restarts when your dictation finishes." --instance updates`. Capture `$C snapshot --role dialog --path updates/wait-install.aria.txt --instance updates` and `$C screenshot --path updates/wait-install.png --instance updates`; the install button remains disabled.
- **Restarting.** `$C set-update --file /tmp/openyap-updates/installing.json --instance updates`, then `$C wait --role dialog --has-text "Restarting OpenYap…" --instance updates`. `$C snapshot --role dialog --path updates/installing.aria.txt --instance updates` contains the restarting status and no button. Capture `$C screenshot --path updates/installing.png --instance updates`.
- **Retry a check.** `$C set-update --file /tmp/openyap-updates/error-check.json --instance updates`, then `$C hover --role button --name "OpenYap updates" --instance updates`. `$C wait --role dialog --has-text "Could not reach github.com." --instance updates` passes. Capture `$C snapshot --role dialog --path updates/error-check.aria.txt --instance updates` and `$C screenshot --path updates/error-check.png --instance updates`. `$C click --role button --name "Try again" --instance updates` makes `$C wait --role button --name "Checking for updates" --attr-is aria-disabled=true --instance updates` pass.
- **Retry a download.** `$C set-update --file /tmp/openyap-updates/error-download.json --instance updates`, then `$C hover --role button --name "OpenYap updates" --instance updates`. `$C wait --role dialog --has-text "The connection to github.com was lost." --instance updates` passes. Capture `$C snapshot --role dialog --path updates/error-download.aria.txt --instance updates` and `$C screenshot --path updates/error-download.png --instance updates`. `$C click --role button --name "Try again" --instance updates` makes `$C wait --role dialog --has-text Downloading --instance updates` pass. Capture `$C screenshot --path updates/retry-download.png --instance updates`.
- **Check from an available update.** `$C set-update --file /tmp/openyap-updates/available.json --instance updates`, then `$C click --role button --name "OpenYap updates" --instance updates`. `$C wait --role button --name "Checking for updates" --attr-is aria-disabled=true --instance updates` passes.
- **Pointer peek.** Restore available with `$C set-update --file /tmp/openyap-updates/available.json --instance updates`. `$C click --role button --name Sidebar --instance updates` and `$C wait --role button --name Sidebar --attr-is aria-expanded=false --instance updates` hide the sidebar. `$C hover --testid sidebar-edge --instance updates`, then `$C wait --css '[data-slot="sidebar-wrapper"]' --attr-is data-peek=true --instance updates`. Hover `OpenYap updates` with `$C hover --role button --name "OpenYap updates" --instance updates`, wait with `$C wait --role dialog --has-text "Check for updates from the sidebar" --instance updates`, then `$C hover --role button --name "Update and restart" --instance updates`. The same `data-peek=true` wait passes. Capture `$C screenshot --path updates/pointer-peek.png --instance updates` and `$C snapshot --role dialog --path updates/pointer-peek.aria.txt --instance updates`.
- **Keyboard peek.** After `$C press --key Escape --instance updates`, `$C shell --instance updates` reports `pinned: false`, `peek: false`, and Sidebar focused. Run `$C press --key Tab --instance updates`, then `$C wait --css '[data-slot="sidebar-wrapper"]' --attr-is data-peek=true --instance updates`. Repeat `$C press --key Tab --instance updates` seven more times; `$C shell --instance updates` reports OpenYap updates focused and `peek: true`. `$C wait --role dialog --has-text "Check for updates from the sidebar" --instance updates` passes. Two more `$C press --key Tab --instance updates` commands focus Release notes, then Update and restart, as shown by `$C shell --instance updates` after each. Capture `$C screenshot --path updates/keyboard-peek.png --instance updates` and `$C snapshot --role dialog --path updates/keyboard-peek.aria.txt --instance updates`.
- **Check confirmation expiry.** Restore idle with `$C set-update --file /tmp/openyap-updates/idle.json --instance updates`, click About's Check for updates, and wait for Checking for updates. Restore idle again the same way, then hover the sidebar Check for updates button. `$C wait --text "OpenYap is up to date" --loose --instance updates` passes. Capture the message. `$C wait --text "Check for updates · Not checked yet" --instance updates` passes after the five-second confirmation expires; capture again. Use visible text: the popup has no tooltip role.
- **Finish.** `$C stop --instance updates` keeps actions.jsonl, the screenshots, snapshots, and final-state.json in the run folder.

## Gotchas

- `set-update` installs a stand-in updater. This proves the window's controls and messages, not a release feed, download, dictation wait, or actual restart. The check of the real updater is `scripts/verify-updater.mjs`. Its `prepare` mode only wraps the built `out/main/index.js` and runs no check. `accept` installs 0.0.2 from a local feed, and `reject` refuses 0.0.3 signed with another certificate. Both need a packaged 0.0.1 in `<folder>/install/OpenYap.app` and the newer zip and `latest-mac.yml` in `<folder>/feed`. The full command sequence is under "Real updater" below.
- About keeps the accessible name `Check for updates` while checking. `$C wait --section "About OpenYap" --role button --name "Checking for updates" --disabled --instance updates` failed because that name belongs to the sidebar control.
- Keyboard Escape did not reliably dismiss the changelog on the first press. After reaching Update and restart by Tab, `$C press --key Escape --instance updates` returned focus to OpenYap updates but `$C wait --role dialog --count 0 --instance updates` timed out. The dialog was still visible in `updates/keyboard-escape.png` and its ARIA snapshot. A second Escape closed it. Do not claim first-Escape dismissal is proven.
- The fixture version is deliberately fixed. Compare the installed-version line with About, not with the fixture's release number. A reload reads the stand-in's installed version `0.1.0`.
- `$C help --instance updates` exposes no clock or reduced-motion command. Relative-time rollover, the brief up-to-date tooltip, and reduced-motion spinner behavior from the former e2e suite were not driven in this recipe.

## Real updater

This builds 0.0.1, 0.0.2, and a 0.0.3 signed with another certificate in a scratch folder, then runs both checks. Nothing goes into `/Applications`. The closing `pnpm build` removes the wrapper that `prepare` adds.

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

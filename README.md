![OpenYap: Stop typing. Talk into any app. The pill records a dictation over the Analytics window.](docs/assets/banner.png)

# OpenYap

OpenYap is an open source dictation app for macOS. It turns speech into cleaned text and pastes it at the cursor.

## Install

On a Mac with Apple Silicon, run this in Terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/cmglezpdev/openyap/main/install.sh | sh
```

The script downloads the latest signed release, installs it in `/Applications`, and opens it. Run the same command to upgrade. It quits every running copy before replacing it.

OpenYap is self-signed and is not notarized by Apple. The script uses `curl`, which does not quarantine downloads, so the installed app opens without the Gatekeeper warning shown for browser downloads. See [releases and installation](docs/release.md) for version and install-folder options.

## Privacy

OpenYap shares anonymous counts of requests, words, audio time, and cost, grouped by provider and model. It never sends your text or target apps through telemetry. OpenYap also sends one daily ping with its version and sharing state, even when sharing is off. The ping and the usage counts share one random install ID, which says nothing about you or your Mac. Turn usage sharing off or see the pending JSON in Settings → About. See [telemetry](docs/telemetry.md) for the full field list and retention rules.

## Logs

OpenYap keeps a log on your Mac so you can find problems after days of use. Choose Help → Show Logs to open the folder, `~/Library/Application Support/openyap/logs/`. The log never leaves your Mac.

Each UTC day has its own file, `YYYY-MM-DD.jsonl`, with one JSON object per line:

```json
{"time":"2026-12-16T14:03:11.204Z","level":"info","msg":"Dictation delivered","version":"0.9.0","sessionId":"…","recordedSeconds":4.2,"processingMs":1830,"target":{"bundleId":"com.apple.Notes","appName":"Notes"},"words":12}
```

`level` is `info`, `warn` or `error`. An error line has an `err` object with `name`, `message` and `stack`. A failed dictation names its failure only as a category, such as `{"reason":"http","status":400}`, because a provider's error can quote what it was sent. The log records startup, each dictation that ends, errors, crashes and warnings. It holds counts and durations, never your dictated text, prompts or API keys. OpenYap deletes files older than 14 days when it starts. A dev run writes to `.openyap-dev/logs/` instead.

To see what went wrong without reading the files, run `pnpm logs` from a checkout. It counts starts, dictations, errors and warnings, groups warnings and errors by message and prints the latest ones. `--days 1` limits it to today, `--all` adds info lines and `--dir` reads another folder.

## Develop

Use macOS with the Node.js version in `.node-version` and the pnpm version in `packageManager`.

Install dependencies and start the app:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` keeps this checkout's settings, API keys, history database and recordings in `.openyap-dev/`, so worktrees running side by side never overwrite each other's data or the installed app's. The first run copies `settings.json`, `secrets.json`, `openyap.db` and `recordings/` from the installed app. The recordings are APFS clones, so they take no extra disk. Delete `.openyap-dev/` to copy them again. Removing the worktree removes it too.

Run the checks. The e2e suite and the perf scripts launch the built app, so run `pnpm build` before them:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

The landing page in `site/` is a separate pnpm project with its own lockfile. Install it with `pnpm --dir site install --frozen-lockfile`, then run its tests with `pnpm test:site` and build it with `pnpm --dir site build`. `pnpm --dir site og` renders the link preview, `site/public/og.png`, and this README's banner, `docs/assets/banner.png`, from the page's Analytics film.

`pnpm format` fixes what `pnpm lint` can fix. `pnpm test:e2e` runs the app in the background with invisible windows. Set `OPENYAP_E2E_VISIBLE=1` to watch them.

The [feature map](.agents/skills/verify-openyap/features/README.md) lists what a user can do in the app and how to drive each feature.

Licensed under the [MIT license](LICENSE).

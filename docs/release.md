# Release OpenYap for macOS

`pnpm dist` builds the Swift helper and the app, then writes `dist/OpenYap-<version>-arm64.dmg` and `dist/OpenYap-<version>-arm64.zip`. Only Apple Silicon builds exist.

## Publish a release

Use `feat:` commits to raise the minor version and `fix:` commits to raise the patch version before 1.0. Commits such as `chore:`, `docs:`, and `ci:` alone do not make a release.

1. Merge changes into `main`. The release-please workflow opens or updates a version PR with the version in `package.json` and notes in `CHANGELOG.md`.
2. Merge the version PR. release-please creates a `v<version>` tag and a draft GitHub release. Its workflow dispatches `release.yml` at that tag because tags made with `GITHUB_TOKEN` do not start other workflows.
3. The release workflow builds on `macos-26`, signs the app, checks its signature and certificate requirement, and uploads the DMG, the zip and `latest-mac.yml`. It then publishes the draft release.

The `release` environment needs two secrets, both from the same certificate used for local release builds. Limit the environment to tags matching `v*` and keep no copy of them in the repository secrets, so only a release run can read them:

- `OPENYAP_SIGNING_CERTIFICATE`: the base64 contents of `certificate.p12`.
- `OPENYAP_SIGNING_PASSWORD`: the contents of `password`.

It also reads the Actions variable `POSTHOG_KEY`, the PostHog project key for anonymous usage (see [telemetry](telemetry.md)). A release built without it never sends usage.

The workflow restores the secrets with private file permissions into `$RUNNER_TEMP/openyap-signing` and passes that folder as `OPENYAP_SIGNING_DIR`. It removes the files after the build. Keep the originals in a password manager.

If a build fails, rerun it at the same tag:

```sh
gh workflow run release.yml --ref v0.1.0
```

A PR that changes release files builds with a throwaway certificate and publishes nothing. A manual run at a branch also uses a throwaway certificate. Test builds are available as the `macos-arm64` workflow artifact. The release workflow publishes the DMG, the zip, and `latest-mac.yml`. The app's updater reads `latest-mac.yml` from the newest published release. `scripts/release-notes.mjs` writes its notes from `CHANGELOG.md`. The `releaseNotes` field holds the version's section in plain text, which apps up to 0.8.3 read. The `changelog` field holds every release up to the version, newest first, so the app can show each release the user skipped.

## When an update is interrupted

User data lives in `~/Library/Application Support/openyap`, outside the bundle, so no update step can touch history, settings or keys.

| Step | Where it writes | If the app crashes or the Mac loses power |
| --- | --- | --- |
| Download | `~/Library/Caches/openyap-updater/pending/temp-OpenYap-<version>-arm64.zip` | The installed app is untouched. electron-updater checks the zip's sha512 before it renames the temp file, and hashes a cached zip again on the next launch. A partial or damaged zip is downloaded again. |
| Squirrel prepares the update | `~/Library/Caches/io.github.cmglezpdev.openyap.ShipIt/update.*` | The installed app is untouched. Squirrel unpacks the zip there and checks its signature. Once it is ready, ShipIt installs on any exit of the app, a crash included, but does not relaunch. A reboot drops the ShipIt job, and the app offers the update again. |
| ShipIt swaps the bundle | The install path and a folder in `$TMPDIR` | ShipIt copies the new bundle next to the old one, renames the old bundle into `$TMPDIR`, then renames the new one into place. Both are on the Data volume, so each rename is atomic and a half-written bundle never sits at the install path. The two renames ran 1 ms apart in the test run. A power cut between them leaves no app at the install path. |

Two cases need the user to run the install command again. The first is a power cut in the 1 ms between the renames. The second is a power cut in the few seconds before macOS flushes the new bundle's files to disk. Squirrel does not `fsync` them, so the bundle can come back incomplete and macOS reports it as damaged. Both leave the user's data as it was. Closing these windows would need our own installer that swaps the two bundles with `renamex_np(RENAME_SWAP)` after an `F_FULLFSYNC`. We keep Squirrel, because the risk is small and the install command recovers from it.

## Install a release

```sh
curl -fsSL https://raw.githubusercontent.com/cmglezpdev/openyap/main/install.sh | sh
```

The installer supports macOS on Apple Silicon, including shells running under Rosetta. It downloads the latest release zip with `curl`, unpacks it with `ditto`, and verifies it with `codesign --verify --deep --strict`. It then asks every running copy of OpenYap to quit, replaces the one in the install folder, and opens the new copy. Run the command again to upgrade.

By default, it installs in `/Applications`. Set `OPENYAP_INSTALL_DIR` to use another folder and `OPENYAP_VERSION` to select a version. A leading `v` is optional:

```sh
curl -fsSL https://raw.githubusercontent.com/cmglezpdev/openyap/main/install.sh | \
	OPENYAP_INSTALL_DIR="$HOME/Applications" OPENYAP_VERSION=0.1.0 sh
```

The install workflow builds a local signed zip and tests installation and replacement in a temporary folder. It needs no published release or repository signing secrets.

## Signing

OpenYap has no Apple Developer ID. It is signed with a self-signed certificate called `OpenYap Self-Signed`.

The certificate matters because macOS ties the Microphone and Accessibility permissions to the app's designated requirement. With the certificate, that requirement is `identifier "io.github.cmglezpdev.openyap" and certificate leaf = H"<certificate hash>"`, which stays the same from one build to the next. An unsigned or ad-hoc signed build has a requirement made from its own hash instead, so every new build would lose both permissions.

electron-builder signs only with certificates that macOS trusts, so `electron-builder.yml` turns its signing off and the `afterPack` hook `scripts/sign-mac.mjs` signs instead. The hook creates a temporary keychain, imports the certificate, and puts the keychain on the user's keychain search list, because `codesign` on macOS 26 finds an identity only there. It then signs `Contents/Resources/openyap-helper` and the app, checks the result with `codesign --verify --deep --strict`, and deletes the keychain, which also takes it off the search list. It never touches the login keychain.

The certificate is not trusted by Gatekeeper, and the app is not notarized. A copy that a browser downloads is quarantined, and macOS refuses to open it. A copy that curl downloads, or that you build yourself, has no quarantine flag and opens.

### Create the certificate once

```sh
scripts/create-signing-cert.sh
```

It writes `certificate.p12` and `password` to `~/.config/openyap-signing`, or to the folder in `$OPENYAP_SIGNING_DIR`. It refuses to overwrite an existing certificate.

Back up both files in a password manager. A build signed with a new certificate cannot keep the permissions of a copy signed with the old one, so every user would have to grant Microphone and Accessibility again.

To restore the certificate on another Mac, put both files back in `~/.config/openyap-signing` with mode `600`.

### Check a build

```sh
codesign --verify --deep --strict dist/mac-arm64/OpenYap.app
codesign -d -r- dist/mac-arm64/OpenYap.app
```

The second command must print `certificate leaf = H"…"` and no `cdhash`.

## Install a local build

Mount the dmg and drag `OpenYap.app` to `/Applications`, or copy it:

```sh
ditto dist/mac-arm64/OpenYap.app /Applications/OpenYap.app
```

## Cold start

```sh
OPENYAP_BINARY="$PWD/dist/mac-arm64/OpenYap.app/Contents/MacOS/OpenYap" pnpm perf:cold-start
```

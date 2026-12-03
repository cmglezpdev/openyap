# Building OpenYap for macOS

`pnpm dist` builds the Swift helper and the app, then writes `dist/OpenYap-<version>-arm64.dmg` and `dist/OpenYap-<version>-arm64.zip`. Only Apple Silicon builds exist.

## Signing

OpenYap has no Apple Developer ID. It is signed with a self-signed certificate called `OpenYap Self-Signed`.

The certificate matters because macOS ties the Microphone and Accessibility permissions to the app's designated requirement. With the certificate, that requirement is `identifier "io.github.cmglezpdev.openyap" and certificate leaf = H"<certificate hash>"`, which stays the same from one build to the next. An unsigned or ad-hoc signed build has a requirement made from its own hash instead, so every new build would lose both permissions.

electron-builder signs only with certificates that macOS trusts, so `electron-builder.yml` turns its signing off and the `afterPack` hook `scripts/sign-mac.mjs` signs instead. The hook creates a temporary keychain, imports the certificate, signs `Contents/Resources/openyap-helper` and then the app, checks the result with `codesign --verify --deep --strict`, and deletes the keychain. It never touches the login keychain.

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

# Accessibility onboarding

Accessibility onboarding explains why OpenYap needs Accessibility permission, opens the macOS permission request, and switches to Settings by itself once the permission is granted.

## Sub-features

- `onboarding-screen` shows the explanation in place of Settings while permission is denied.
- `onboarding-request` asks macOS for the permission from the `Allow Accessibility` button without showing an error.
- `onboarding-handoff` replaces the screen with Settings within about a second of the grant.

## How to get to it (user POV)

- Open OpenYap on a Mac where it has no Accessibility permission.
- Remove OpenYap from System Settings → Privacy & Security → Accessibility while it runs.

## Driving it with control-openyap

Preconditions:

- `$C launch --accessibility denied` and `$C doctor` reports `ok: true` with `accessibility: denied`.

- **Screen.** Run `$C wait --text "Let OpenYap paste where you type"` and `$C count --role heading --name Settings`. The text is visible and the count is `0`. Capture `$C screenshot --path onboarding/denied.png` and `$C snapshot --path onboarding/denied.aria.txt`.
- **Request.** Click the button. Run `$C click --role button --name "Allow Accessibility"`. `$C count --role alert` returns `0`.
- **Grant.** Stand in for the user enabling OpenYap in System Settings. Run `$C set-accessibility --value granted`.
- **Handoff.** Run `$C wait --role heading --name Settings` and `$C wait --text "Let OpenYap paste where you type" --state hidden`. Both pass with no reload.
- **Revoke.** Run `$C set-accessibility --value denied`, then `$C wait --text "Let OpenYap paste where you type"`. The onboarding screen returns.
- **Proof.** Run `$C screenshot --path onboarding/granted.png --full-page`. The pair of screenshots and the two waits in `actions.jsonl` show the handoff.

## Gotchas

- Proven through `control-openyap` on commit `9049e55`: Screen, Request, Grant, and Handoff. Revoke follows from the same polling and has not been run through this driver.
- The grant is simulated. This instance never opens the macOS permission prompt and never reads the real Accessibility state, so it cannot prove the System Settings round trip. Say so in the report.
- The button is disabled until the first permission check returns. Wait for the text before clicking.
- The app checks the permission every 500 ms. Use `wait`, not an immediate `count`, after `set-accessibility`.
- Do not use `tccutil` or change real Accessibility permissions on the user's Mac to test this.

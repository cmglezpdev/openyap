# Accessibility onboarding

Accessibility onboarding explains why OpenYap needs Accessibility permission, opens the macOS permission request, and switches to the app by itself once the permission is granted. If the permission is lost later, the app stays open and shows a banner instead.

## Sub-features

- `onboarding-screen` shows the explanation in place of the app while permission is denied, no grant has been seen since the window loaded, and no Transcription model is saved.
- `onboarding-request` asks macOS for the permission from the `Allow Accessibility` button without showing an error.
- `onboarding-handoff` replaces the screen with the app within about a second of the grant. The page is Speech to text on a first launch and History once a Transcription model is saved.
- `onboarding-banner` keeps the app open when the permission is revoked after a grant, and shows `OpenYap cannot paste without Accessibility permission. Your dictations stay in History, where you can copy them.` with its own `Allow Accessibility` button.

## How to get to it (user POV)

- Open OpenYap on a Mac where it has no Accessibility permission and no Transcription model is saved. The onboarding screen shows.
- Remove OpenYap from System Settings → Privacy & Security → Accessibility while it runs. The banner shows above the current page.

## Driving it with control-openyap

Preconditions:

- `$C launch --accessibility denied` and `$C doctor` reports `ok: true` with `accessibility: denied`.

- **Screen.** Run `$C wait --text "Let OpenYap paste where you type"`, `$C count --role heading --name "Speech to text"`, and `$C count --role link --name History`. The text is visible and both counts are `0`. Capture `$C screenshot --path onboarding/denied.png` and `$C snapshot --path onboarding/denied.aria.txt`.
- **Request.** Click the button. Run `$C click --role button --name "Allow Accessibility"`. `$C count --role alert` returns `0`.
- **Grant.** Stand in for the user enabling OpenYap in System Settings. Run `$C set-accessibility --value granted`.
- **Handoff.** Run `$C wait --role heading --name "Speech to text"` and `$C wait --text "Let OpenYap paste where you type" --state hidden`. Both pass with no reload. Capture `$C screenshot --path onboarding/granted.png --full-page`.
- **Revoke.** Run `$C set-accessibility --value denied`, then `$C wait --text "OpenYap cannot paste without Accessibility permission" --loose`. The banner appears. `$C count --text "Let OpenYap paste where you type"` returns `0` and `$C count --role heading --name "Speech to text"` returns `1`: the onboarding screen does not return. Capture `$C screenshot --path onboarding/revoked-banner.png --full-page`.
- **Grant again.** Run `$C set-accessibility --value granted`, then `$C wait --text "OpenYap cannot paste without Accessibility permission" --loose --state hidden`. The banner goes away.
- **Proof.** The three screenshots and the waits in `actions.jsonl` show the handoff and the banner.

## Gotchas

- Proven through `control-openyap` on commit `2677182`: every bullet above. The History handoff for a user with a saved Transcription model follows `tests/e2e/onboarding.spec.ts` and has not been run through this driver.
- The grant is simulated. This instance never opens the macOS permission prompt and never reads the real Accessibility state, so it cannot prove the System Settings round trip. Say so in the report.
- The button is disabled until the first permission check returns. Wait for the text before clicking.
- The app checks the permission every 500 ms. Use `wait`, not an immediate `count`, after `set-accessibility`.
- The banner has role `status`, and so do the `Saved` marks and other status lines on the pages. `$C wait --role status` on the main window can match several elements and fail. Wait on the banner text with `--text ... --loose`, as above.
- Do not use `tccutil` or change real Accessibility permissions on the user's Mac to test this.

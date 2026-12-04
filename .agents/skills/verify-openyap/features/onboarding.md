# Setup checklist

A first launch teaches dictation, then guides Microphone, Accessibility, API key, models, and a first dictation. Permissions update live. The key and speech model are required. Finishing or skipping the dictation opens History. A configured install keeps its pages when Accessibility is revoked.

## Sub-features

- `onboarding-intro` has What it does, Cleanup, Dictionary, and Your own key tabs. Shortcut labels come from the saved hotkeys.
- `onboarding-permissions` checks both permissions every 500 ms while visible, and on focus or visibility changes. Microphone grants start a real level meter; leaving the step stops its tracks.
- `onboarding-provider` reuses the API key form and model pages. Saving a model keeps the wizard open.
- `onboarding-try` focuses a textarea and starts or stops the real pill pipeline. Key and speech model are required before it unlocks.
- `onboarding-banner` leaves pages and drafts in place after Accessibility is revoked.

## How to get to it (user POV)

- Launch OpenYap without a saved speech to text model. The dashboard opens on the intro.
- Select Your own key, then Set up OpenYap, or continue through every intro tab.
- Use Continue or a checklist row to move between setup steps. Skip for now is available only after the required provider setup.
- Revoke Accessibility after setup to see the existing warning above the current page.

## Driving it with control-openyap

Preconditions: build, then `$C launch --accessibility denied --microphone not-determined`, and `$C doctor`. Keep the returned provider URL as `$URL`. The instance stays hidden and muted.

- **Intro.** Run `$C windows` immediately to record that OpenYap opened at launch. Capture `$C screenshot --path onboarding/intro.png`. Click each of the four tabs by role and name, then `$C click --role button --name "Set up OpenYap"` from Your own key.
- **Microphone.** Capture Not asked. Run `$C click --role button --name "Allow microphone"`, `$C set-microphone --value denied`, and `$C wait --role button --name "Microphone Denied"`. Capture the denial. Click Open Microphone settings, run `$C set-microphone --value granted`, and wait for the progressbar Microphone level. Capture the moving meter, then click Continue.
- **Accessibility.** Click Allow Accessibility and wait for the button Accessibility Waiting. Capture it. Run `$C set-accessibility --value granted` and wait for Accessibility Done. Capture it, then click Continue.
- **Key.** Continue is disabled. Select OpenAI-compatible, fill Name, API key, and Base URL with a fixture key and `$URL`, then click Add key. Wait for API key Done and click Continue.
- **Models.** Continue stays disabled until a speech model is saved. Click the radio `whisper-1, OpenAI, No price listed`; wait for Models Done. Optionally choose Cleanup, optional and the radio `Cleanup, Other, No price listed`. Click Continue. The wizard must still be present after each save.
- **Dictation.** Click Start / stop dictation, run `$C wait-audio`, and capture the main window and recording pill. Click Start / stop dictation again and run `$C sessions --wait-state delivered`. Read `$C requests`, `$C settings`, and `$C files`. The textarea stays empty in clipboard-only mode. Capture it, then click Skip for now and wait for the History heading.
- **Revoke.** Run `$C set-accessibility --value denied` and wait for the text `OpenYap cannot paste without Accessibility permission` with `--loose`. The History page remains. Grant again and wait for the warning to disappear.
- **Window lifecycle.** The first recording primes the tray capture. Run `$C close-window`, `$C windows`, `$C tray --id open`, and `$C windows`. The same main window hides and reopens.
- **Sizes and proof.** Use `$C resize --width 780 --height 540` and `$C resize --width 1200 --height 860` while driving setup. Capture each step and an ARIA snapshot. Keep actions.jsonl and final-state.json, then stop the instance.

- **Accessibility request timeout.** With permission denied, open Accessibility Denied, click Allow Accessibility, and wait for Accessibility Waiting. Capture it. `$C wait --role button --name "Accessibility Denied" --timeout 20000` passes after the 15-second wait ends. Capture again, retry, grant with `$C set-accessibility --value granted`, and wait for Accessibility Done before continuing.

## Gotchas

- The native grants are simulated. This verifies the UI and live polling, not the real macOS dialogs or System Settings round trip. Do not change the user's real permissions.
- The microphone is Chromium's fake tone, the provider is local, and paste is clipboard-only. This run cannot prove global hotkeys firing or real paste into the textarea or another app. Do not insert canned text into the textarea and describe it as a paste proof.
- Both finish paths require a key and speech model. Finish setup also requires text in the textarea. Use Skip for now in this hidden instance.
- Models scroll at the minimum size; the setup footer stays visible.
- The button names of checklist rows include their derived status, for example Microphone Done. Wait for that name after a simulated grant.
- Proven with screenshots and action logs under docs/evidence/onboarding.

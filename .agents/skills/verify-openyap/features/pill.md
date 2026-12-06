# Pill states and position

The pill is the small floating capsule that stays above other windows. It tells a user when dictation is not set up, shows why a recording failed, and can be dragged to a new position that is kept across restarts.

## Sub-features

- `pill-disabled` shows a dimmed pill on first launch that records nothing.
- `pill-setup-notice` shows `Choose a speech to text model first.` on hover and opens Speech to text on click.
- `pill-enable` enables the pill as soon as a Transcription model is saved.
- `pill-error-notice` shows an error popup with the provider's reason and keeps the audio file.
- `pill-layout` uses taller idle (104 × 30), recording (128 × 36), and processing (34 px tall) capsules. Processing labels reveal from left to right beside three baseline dots, with 14 px side margins. Reduced motion shows all text at once.
- `pill-drag` moves the pill while idle, recording, or processing and saves the position.
- `pill-hide-idle` hides the idle pill, reveals it for recording and processing, and hides it again after delivery.
- `pill-long-error` shows one line with a more hint, then expands the error while hovered.
- `pill-microphone-blocked` is the notice for blocked microphone access. The fake-microphone instance does not reach it with set-microphone; see Gotchas.

## How to get to it (user POV)

- Launch OpenYap. The pill appears near the bottom of the screen with no Dock or menu action needed.
- Hover the pill to read a setup notice. Click it to record, or to open Speech to text when it is disabled.
- Press and drag the pill body to move it.
- Open Settings, then Pill, and switch on Hide when idle. Start dictation from the tray when the pill is hidden.
- Hover a long error to read it in full. A microphone denial is normally changed in macOS System Settings.

## Driving it with control-openyap

Preconditions:

- `$C launch` and `$C doctor` reports `ok: true` with `configured: false`.
- For `pill-error-notice`, launch instead with `$C launch --transcription-error "Transcription service rejected the request"`, or run `$C provider --transcription-error "Transcription service rejected the request"` in the running instance after the other bullets.
- For the active Drag extension, Hide idle, Long error, and Microphone attempt below, use `$C launch --instance analytics --provider-delay 6000`, `$C doctor --instance analytics`, and `$C configure-models --instance analytics`. Keep Hide when idle off until its bullet. You can reuse the [Analytics](./analytics.md) instance. Pass `--instance analytics` on every command, and track the total delivered sessions since launch.

- **Disabled.** Run `$C wait --window pill --css .capsule --attr-is aria-disabled=true`. Capture `$C screenshot --window pill --path pill/disabled.png`.
- **Setup notice.** Hover the pill. Run `$C hover --window pill --css .capsule` and `$C wait --window pill --role status --text-is "Choose a speech to text model first."`. Capture `$C screenshot --window pill --path pill/setup-notice.png`.
- **Click while disabled.** Run `$C click --role link --name Dictionary` and `$C close-window`. `$C windows` reports the `OpenYap` window with `visible: false`. Run `$C click --window pill --css .capsule --force`. `$C windows` now reports it as visible, `$C attr --role link --name "Speech to text" --attr aria-current` returns `page`, and `$C wait --role heading --name "Speech to text"` passes. `$C sessions` has no `recording` entry, `$C files` has no recording, and `$C requests` is empty.
- **Enable.** Run `$C configure-models --roles Transcription`. `$C wait --window pill --css .capsule --attr-is aria-disabled=false` and `$C wait --window pill --role status --count 0` pass.
- **Error notice.** With the transcription error set, run `$C configure-models --roles Transcription`, `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, and `$C click --window pill --role button --name "Confirm recording"`. `$C wait --window pill --role alert --has-text "Transcription service rejected the request"` passes. `$C files` lists one `recordings/*.webm` over 1024 bytes and `$C sessions` ends in `failed`. Capture `$C screenshot --window pill --path pill/error-notice.png`.
- **Drag.** Read the bounds with `$C windows`. Run `$C drag --dx -100 --dy -80`. `$C windows` reports the pill's `x` and `y` lower by 100 and 80, and `$C settings` shows `pillPosition` with the new values. In the delayed, configured analytics instance, start recording with `$C click --window pill --role button --name "Start recording" --instance analytics` and `$C wait-audio --instance analytics`. Read bounds, run `$C drag --dx -40 --dy -30 --instance analytics`, then read `$C windows --instance analytics` and `$C settings --instance analytics`. Capture `$C screenshot --window pill --path pill/drag-recording.png --instance analytics` and `$C snapshot --window pill --path pill/drag-recording.aria.txt --instance analytics`. Confirm with `$C click --window pill --role button --name "Confirm recording" --instance analytics` and wait with `$C wait --window pill --css '[data-presentation="processing"]' --count 1 --instance analytics`. Read bounds and drag by -40, -30 again. Both states moved without cancelling; capture `pill/processing-after-drag.png` and `pill/processing-after-drag.aria.txt` while processing. Bounds can also change as the capsule changes size. Read the saved position after delivery, and use `$C sessions --wait-state delivered --count <total-delivered> --timeout 30000 --instance analytics`, `$C requests --instance analytics`, and `$C files --instance analytics` for delivery proof.
- **Hide idle.** In Settings run `$C click --role switch --name "Hide when idle" --instance analytics`. `$C wait --window pill --css '[data-hidden]' --attr-is data-hidden=true --instance analytics` passes; capture `pill/hide-idle.png` and `$C snapshot --path pill/hide-idle-settings.aria.txt --instance analytics`. `$C settings --instance analytics` shows hideIdlePill true. Run `$C reload --instance analytics` and `$C wait --role switch --name "Hide when idle" --attr-is aria-checked=true --instance analytics`. The preceding recording primes the tray capture. Run `$C tray --id toggle --instance analytics`, `$C wait-audio --instance analytics`, and `$C wait --window pill --css '[data-hidden]' --attr-is data-hidden=false --instance analytics`. Capture `pill/hide-recording.png` and `pill/hide-recording.aria.txt`. Confirm recording, wait for data-presentation processing, and repeat the data-hidden=false wait; capture `pill/hide-processing.png` and `pill/hide-processing.aria.txt`. Wait for the next total delivered count with a 30000 ms timeout. The data-hidden=true wait then passes. Capture `pill/hide-after-delivery.png` and `pill/hide-after-delivery.aria.txt`; the latter is empty. Read sessions, requests, and files. Switch Hide when idle off again before the next bullet.
- **Long error.** Run `$C provider --transcription-error "The transcription provider rejected this recording because the configured service is temporarily unavailable. Please check your provider settings, retain this recording, and try the request again later." --instance analytics`. Start recording, wait-audio, and confirm with the same commands as Drag. `$C wait --window pill --role alert --has-text "The transcription provider rejected this recording" --instance analytics` passes. Run `$C drag --dx -200 --dy 0 --instance analytics` to move the capsule and leave the driver's pointer off the notice. `$C wait --window pill --css '[data-expanded]' --attr-is data-expanded=false --instance analytics` and `$C wait --window pill --text more --instance analytics` pass. Capture `$C screenshot --window pill --path pill/long-error-collapsed.png --instance analytics` and `$C snapshot --window pill --path pill/long-error-collapsed.aria.txt --instance analytics`; the screenshot shows one ellipsized line and more. Run `$C hover --window pill --css .capsule --instance analytics`, wait for data-expanded=true, and `$C wait --window pill --text more --count 0 --instance analytics`. Capture `pill/long-error-expanded.png` and `pill/long-error-expanded.aria.txt`; the error now wraps and fits in the window. `$C sessions --instance analytics` shows failed and `$C files --instance analytics` retains the audio. Run `$C provider --clear --instance analytics` afterwards.
- **Microphone attempt, not driven.** Run `$C set-microphone --value denied --instance analytics`, then `$C click --window pill --role button --name "Start recording" --instance analytics`. `$C doctor --instance analytics` reports microphone denied, but `$C wait-audio --instance analytics` still succeeds. Capture `pill/microphone-denied-still-recording.png` and `$C snapshot --window pill --path pill/microphone-denied-still-recording.aria.txt --instance analytics`, which shows Recording controls. The attempted `$C wait --window pill --role alert --has-text "Microphone blocked" --instance analytics` timed out. Cancel with `$C click --window pill --role button --name "Cancel recording" --instance analytics`, wait for `$C wait --window pill --css '[data-session-id]' --count 0 --instance analytics`, and restore `$C set-microphone --value granted --instance analytics`. Sessions show cancelled, with no additional provider request or retained recording. The blocked notice itself remains unverified.
- **Layout.** Launch with `$C launch --provider-delay 6000`, then run `$C configure-models`. Run `$C pill-layout --path pill/idle.png`, start recording, `$C wait-audio`, and `$C pill-layout --path pill/recording.png`. Confirm, then run `$C pill-layout --label Transcribing --path pill/transcribing.png` and `$C pill-layout --label "Cleaning up" --path pill/cleaning.png`. Start `$C pill-layout --label Pasting --path pill/pasting.png` while cleanup is pending so it captures the short paste state. Each screenshot has JSON dimensions, margins, and baseline offset plus an ARIA snapshot beside it. Processing widths are 122.703125, 118.9375, and 91.625 px; both margins are 14 px, the label-to-dots gap is 2.5 px, and the resting dots' bottom equals the text baseline.
- **Reduced motion.** During a second dictation run `$C pill-layout --label Transcribing --motion reduce --path pill/reduced-motion.png`. The JSON shows `animations: []` and `lettersVisible: true`. Restore with `$C pill-layout --motion no-preference`. Normal motion JSON shows letter delays from `0s` to `0.275s` in 25 ms steps.
- **Proof.** Keep the notice screenshots, all five layout screenshots and their JSON/ARIA files, the reduced-motion screenshot, the `windows` output before and after the drag, and the `settings` output.
- **Additions proof.** Keep the recording/processing drag, hide-idle, long-error, and microphone-attempt screenshots and ARIA snapshots with actions.jsonl, sessions, requests, files, and settings. `$C clipboard --instance analytics` has the same fingerprint before and after delivery. Finish with `$C stop --instance analytics`.

## Gotchas

- The disabled capsule has `aria-disabled=true`, so the disabled click needs `--force`. A click without it times out with `element is not enabled`.
- The main window is already visible after launch. Hide it with `$C close-window` before the disabled click, or `visible` proves nothing.
- The pill window grows to fit a notice. Take the notice screenshot after the `wait` passes, or the popup is cut off. Take it right away: the error popup goes away after about 6 seconds.
- A drag shorter than 5 px counts as a click and starts a recording.
- The position restoring after a restart is not reachable here: `stop` deletes the user-data directory. Prove the saved value with `$C settings`, and report the restart as not driven. `src/main/windows/position.test.ts` and `src/main/storage/settings.test.ts` cover it.
- Hide when idle prevents clicking the pill to start. Use the primed tray toggle; global hotkeys are not driven by this instance. With both providers delayed 6000 ms, delivery needs a timeout longer than the default 10000 ms. The delivered count is cumulative.
- Long provider errors are cut at 200 characters. This recipe proves the displayed error expands; it does not prove a 900-character capture error scrolls or that no animation frame clips. Hovering `[data-hidden]` or the main Settings link did not collapse the notice. The -200 px drag above did, and also moves the pill.
- Real microphone denial is not proven. `$C set-microphone --value denied --instance analytics` changes the reported system status, but the fake microphone continued recording and no Microphone blocked alert appeared. Denying the capture itself is not offered by the driver. Silent capture and disconnected-microphone notices were not driven either; no command changes the fake tone or stops its device.

## Notch placement

`pill-notch` merges the active pill with the primary display's top edge. Idle is always hidden and click-through. Corner has 110-point wings, Wide has 150-point wings. Only Wide draws the tape behind the camera. Displays without a notch use a 220-point Corner strip or a 300-point Wide strip, both 34 points tall.

### Isolated strip recipe

The clipboard-only platform returns no notch measurements. This recipe proves the strip fallback, settings, recording controls, status, and notices. It does not prove camera alignment or native mouse pass-through.

1. Run `$C launch --instance notch --provider-delay 6000`, `$C doctor --instance notch`, and `$C configure-models --instance notch`.
2. Open Settings and choose Off under Sound. Start a recording from the floating pill, wait with `$C wait-audio --instance notch`, then cancel. This primes the tray toggle used while the notch is hidden.
3. Run `$C click --role link --name Settings --instance notch` and `$C click --section Pill --role radio --name Notch --instance notch`.
4. Run `$C settings --instance notch`. Expect `pillPosition: notch` and `notchLayout: corner`. The Notch layout row shows Corner and Wide. Hide when idle is absent. `$C wait --window pill --css .notch-surface --attr-is data-hidden=true --instance notch` passes.
5. Run `$C tray --id toggle --instance notch`, then `$C wait-audio --instance notch`. Capture `$C screenshot --window pill --path pill/notch-corner-recording.png --instance notch` and an ARIA snapshot. Expect a red dot, moving tape on the left, elapsed time, Cancel recording, and Confirm recording on the right. The island is 220 × 34 points. `$C windows --instance notch` reports the primary display's top y and a transparent area below the island for animation.
6. Run `$C click --section Pill --role button --name Wide --instance notch`. Capture `pill/notch-wide-recording.png`. The island is 300 points wide and the tape spans the strip beneath the controls. Settings reports `notchLayout: wide`.
7. Confirm from the pill. Wait for `Transcribing`, then `Cleaning up` on the pill's status role. The left wing shows three working dots. Capture each state. After delivery, wait for `.notch-surface` with `data-hidden=true`. Check sessions, provider requests, retained audio, and clipboard fingerprints as in the other pill recipes.
8. Set a long provider error with `$C provider --transcription-error "The transcription provider rejected this recording because the configured service is temporarily unavailable. Please check your provider settings, retain this recording, and try the request again later." --instance notch`. Start from the tray, wait for audio, and confirm. Wait for the alert. Capture its single-line state, hover `.notch-island`, then capture the expanded text below the top row. The island grows downward and folds back after dismissal. Repeat with Corner to check wrapping in the narrower strip.
9. Switch back to Center. The floating capsule returns to the bottom and Hide when idle returns to Settings. Check the saved position, then `$C stop --instance notch`.

### Native display follow-up

Rebuild the helper with `node scripts/build-helper.mjs`. Read its measurements with:

```sh
printf '%s\n' '{"id":1,"command":"notches"}' | native/macos-helper/.build/release/openyap-helper
```

This needs access to the macOS display service. The development Mac reports display 1, left 790, width 220, and height 38, in points. A sandbox without display access can return an empty list.

In an isolated instance using the real macOS platform, choose Notch and record through a user action. Capture both layouts at screen scale. Corner must leave the camera empty, with tape only in the left wing and controls only in the right. Wide must carry the tape behind the camera while all controls stay to its right. The black island starts at `display.bounds.y`, including full-screen Spaces. Check that idle clicks reach menu-bar items and that dragging an active island does not move it or save a custom position.

While Notch is selected, close and reopen the lid or connect and disconnect a display. Confirm that the pill follows the primary display and updates its camera geometry or strip fallback. Repeat during a notice. Keep before-and-after bounds, screenshots, settings, and the helper reply. The background clipboard-only driver cannot prove these native display and pointer behaviors; report them as unverified unless driven separately.

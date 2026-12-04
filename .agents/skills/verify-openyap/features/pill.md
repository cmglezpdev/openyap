# Pill states and position

The pill is the small floating capsule that stays above other windows. It tells a user when dictation is not set up, shows why a recording failed, and can be dragged to a new position that is kept across restarts.

## Sub-features

- `pill-disabled` shows a dimmed pill on first launch that records nothing.
- `pill-setup-notice` shows `Choose a speech to text model first.` on hover and opens Speech to text on click.
- `pill-enable` enables the pill as soon as a Transcription model is saved.
- `pill-error-notice` shows an error popup with the provider's reason and keeps the audio file.
- `pill-layout` uses taller idle (104 × 30), recording (128 × 36), and processing (34 px tall) capsules. Processing labels reveal from left to right beside three baseline dots, with 14 px side margins. Reduced motion shows all text at once.
- `pill-drag` moves the pill and saves the position.

## How to get to it (user POV)

- Launch OpenYap. The pill appears near the bottom of the screen with no Dock or menu action needed.
- Hover the pill to read a setup notice. Click it to record, or to open Speech to text when it is disabled.
- Press and drag the pill body to move it.

## Driving it with control-openyap

Preconditions:

- `$C launch` and `$C doctor` reports `ok: true` with `configured: false`.
- For `pill-error-notice`, launch instead with `$C launch --transcription-error "Transcription service rejected the request"`, or run `$C provider --transcription-error "Transcription service rejected the request"` in the running instance after the other bullets.

- **Disabled.** Run `$C wait --window pill --css .capsule --attr-is aria-disabled=true`. Capture `$C screenshot --window pill --path pill/disabled.png`.
- **Setup notice.** Hover the pill. Run `$C hover --window pill --css .capsule` and `$C wait --window pill --role status --text-is "Choose a speech to text model first."`. Capture `$C screenshot --window pill --path pill/setup-notice.png`.
- **Click while disabled.** Run `$C click --role link --name Dictionary` and `$C close-window`. `$C windows` reports the `OpenYap` window with `visible: false`. Run `$C click --window pill --css .capsule --force`. `$C windows` now reports it as visible, `$C attr --role link --name "Speech to text" --attr aria-current` returns `page`, and `$C wait --role heading --name "Speech to text"` passes. `$C sessions` has no `recording` entry, `$C files` has no recording, and `$C requests` is empty.
- **Enable.** Run `$C configure-models --roles Transcription`. `$C wait --window pill --css .capsule --attr-is aria-disabled=false` and `$C wait --window pill --role status --count 0` pass.
- **Error notice.** With the transcription error set, run `$C configure-models --roles Transcription`, `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, and `$C click --window pill --role button --name "Confirm recording"`. `$C wait --window pill --role alert --has-text "Transcription service rejected the request"` passes. `$C files` lists one `recordings/*.webm` over 1024 bytes and `$C sessions` ends in `failed`. Capture `$C screenshot --window pill --path pill/error-notice.png`.
- **Drag.** Read the bounds with `$C windows`. Run `$C drag --dx -100 --dy -80`. `$C windows` reports the pill's `x` and `y` lower by 100 and 80, and `$C settings` shows `pillPosition` with the new values.
- **Layout.** Launch with `$C launch --provider-delay 6000`. Set sound to Off with `$C click --role link --name Settings` and `$C click --section Sound --role radio --name Off` before recording, then `$C configure-models`. Run `$C pill-layout --path pill/idle.png`, start recording, `$C wait-audio`, and `$C pill-layout --path pill/recording.png`. Confirm, then run `$C pill-layout --label Transcribing --path pill/transcribing.png` and `$C pill-layout --label "Cleaning up" --path pill/cleaning.png`. Start `$C pill-layout --label Pasting --path pill/pasting.png` while cleanup is pending so it captures the short paste state. Each screenshot has JSON dimensions, margins, and baseline offset plus an ARIA snapshot beside it. Processing widths are 122.703125, 118.9375, and 91.625 px; both margins are 14 px, the label-to-dots gap is 2.5 px, and the resting dots' bottom equals the text baseline.
- **Reduced motion.** During a second dictation run `$C pill-layout --label Transcribing --motion reduce --path pill/reduced-motion.png`. The JSON shows `animations: []` and `lettersVisible: true`. Restore with `$C pill-layout --motion no-preference`. Normal motion JSON shows letter delays from `0s` to `0.275s` in 25 ms steps.
- **Proof.** Keep the notice screenshots, all five layout screenshots and their JSON/ARIA files, the reduced-motion screenshot, the `windows` output before and after the drag, and the `settings` output.

## Gotchas

- Disabled, setup, click, enable, error, and drag proven through `control-openyap` on commit `2677182`. Layout re-run there through `Cleaning up`; `Pasting` and reduced motion are from run `pill-polish-20261201-032610`, with all PNGs inspected.
- The disabled capsule has `aria-disabled=true`, so the disabled click needs `--force`. A click without it times out with `element is not enabled`.
- The main window is already visible after launch. Hide it with `$C close-window` before the disabled click, or `visible` proves nothing.
- In background mode the main window never takes focus. Assert `visible` in `$C windows`, not `focused`. Focus is only meaningful with `launch --visible`.
- The pill window grows to fit a notice. Take the notice screenshot after the `wait` passes, or the popup is cut off. Take it right away: the error popup goes away after about 6 seconds.
- A drag shorter than 5 px counts as a click and starts a recording.
- The position restoring after a restart is not reachable here: `stop` deletes the user-data directory. Prove the saved value with `$C settings`, and report the restart as not driven. `src/main/windows/position.test.ts` and `src/main/storage/settings.test.ts` cover it.
- The microphone-blocked and silent-capture notices need changes inside the app process that this driver does not offer. They are covered by `src/main/capture-controller.test.ts` and `src/renderer/pill/capture.test.ts`.

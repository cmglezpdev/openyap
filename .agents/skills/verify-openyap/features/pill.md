# Pill states and position

The pill is the small floating capsule that stays above other windows. It tells a user when dictation is not set up, shows why a recording failed, and can be dragged to a new position that is kept across restarts.

## Sub-features

- `pill-disabled` shows a dimmed pill on first launch that records nothing.
- `pill-setup-notice` shows `Set up a transcription API key in Settings first.` on hover and opens Settings on click.
- `pill-enable` enables the pill as soon as a Transcription model is saved.
- `pill-error-notice` shows an error popup with the provider's reason and keeps the audio file.
- `pill-drag` moves the pill and saves the position.

## How to get to it (user POV)

- Launch OpenYap. The pill appears near the bottom of the screen with no Dock or menu action needed.
- Hover the pill to read a setup notice. Click it to record, or to open Settings when it is disabled.
- Press and drag the pill body to move it.

## Driving it with control-openyap

Preconditions:

- `$C launch` and `$C doctor` reports `ok: true` with `configured: false`.
- For `pill-error-notice`, launch instead with `$C launch --transcription-error "Transcription service rejected the request"`.

- **Disabled.** Run `$C wait --window pill --css .capsule --attr-is aria-disabled=true`. Capture `$C screenshot --window pill --path pill/disabled.png`.
- **Setup notice.** Hover the pill. Run `$C hover --window pill --css .capsule` and `$C wait --window pill --role status --text-is "Set up a transcription API key in Settings first."`. Capture `$C screenshot --window pill --path pill/setup-notice.png`.
- **Click while disabled.** Run `$C click --window pill --css .capsule --force`. `$C sessions` has no `recording` entry, `$C files` has no recording, `$C requests` is empty, and `$C windows` reports the `OpenYap` window as visible.
- **Enable.** Run `$C configure-models --roles Transcription`. `$C wait --window pill --css .capsule --attr-is aria-disabled=false` and `$C wait --window pill --role status --count 0` pass.
- **Error notice.** In the error launch, run `$C configure-models --roles Transcription`, `$C click --window pill --role button --name "Start recording"`, `$C wait-audio`, and `$C click --window pill --role button --name "Confirm recording"`. `$C wait --window pill --role alert --has-text "Transcription service rejected the request"` passes. `$C files` lists one `recordings/*.webm` over 1024 bytes and `$C sessions` ends in `failed`. Capture `$C screenshot --window pill --path pill/error-notice.png`.
- **Drag.** Read the bounds with `$C windows`. Run `$C drag --dx -100 --dy -80`. `$C windows` reports the pill's `x` and `y` lower by 100 and 80, and `$C settings` shows `pillPosition` with the new values.
- **Proof.** Keep the three screenshots, the `windows` output before and after the drag, and the `settings` output.

## Gotchas

- Proven through `control-openyap` on commit `9049e55`: Disabled, Setup notice, Enable, and Drag. Click while disabled and Error notice follow `tests/e2e/notices.spec.ts` and have not been run through this driver.
- Background windows ignore real mouse input, so the disabled click needs `--force`. A click without it times out.
- In background mode the Settings window never takes focus. Assert `visible` in `$C windows`, not `focused`. Focus is only meaningful with `launch --visible`.
- The pill window grows to fit a notice. Take the notice screenshot after the `wait` passes, or the popup is cut off.
- A drag shorter than 5 px counts as a click and starts a recording.
- The position restoring after a restart is not reachable here: `stop` deletes the user-data directory. Prove the saved value with `$C settings`, and report the restart as not driven. `tests/e2e/pill.spec.ts` covers it.
- The microphone-blocked and silent-capture notices need changes inside the app process that this driver does not offer. They are covered by `tests/e2e/pill.spec.ts` and `tests/e2e/notices.spec.ts`.

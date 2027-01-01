# Pill states and position

- The pill is `--window pill`. Its capsule is `.capsule`, and its state is in `aria-disabled`, `data-configured` and `data-presentation`. `data-hidden` is on `.pill-surface`.
- A disabled capsule needs `click --force`. Close the main window first with `$C close-window`, or its `visible` proves nothing about the click.
- Launch with `--provider-delay 6000` to see the processing states. A delivery then needs `--timeout 30000`.
- An error notice goes away 3 seconds after it appears. A pointer that already rests on the pill neither holds nor expands it: move the pointer off (`$C drag --dx -200 --dy 0`, or `$C hover --window pill --x 5 --y 400` in Notch) and hover it again. For a long error, set `$C provider --transcription-error` to about 180 characters. Errors are cut at 200.
- The window grows for about a second after a notice appears, and a drag in that time does nothing.
- A drag shorter than 5 px is a click and starts a recording. After a drag no Position radio is checked.
- With `Hide when idle`, or in Notch, start from `$C tray --id toggle`.
- `$C pill-layout --path pill/x.png` writes the size next to the screenshot, and the margins and dot baseline while the pill is processing. The widths in `processingLabels` of `src/shared/pill.ts` were measured with it: measure again after a change to the font, a label or the dots.

## Notch

The clipboard-only platform reports no notch, so this instance draws the strip fallback. `$C drag` and `$C pill-layout` need the floating capsule and fail here, and `doctor` reports `configured: null`. The status has no accessible name: use `$C wait --window pill --css .notch-status --text-is Transcribing`. The done summary stays 2 seconds.

A real notch needs `$C launch --visible --real-platform`. Ask the user first: the helper installs global hotkeys and pastes into the focused app, so clear all shortcuts under Hotkeys before anything else. Capture it with `screencapture -x -R 600,0,600,120 <path>`, because a window screenshot leaves out the camera. Check that the camera stays empty in Corner, that idle clicks reach menu-bar items, and that the pill follows the primary display when the lid closes or a display connects.

## Not proven here

- `Microphone blocked`: `$C set-microphone --value denied` changes the reported status, but the fake microphone keeps recording.
- Silent capture and a disconnected microphone.
- The cost in the notch summary: the fake provider reports none. `src/renderer/pill/PillView.test.tsx` covers it.

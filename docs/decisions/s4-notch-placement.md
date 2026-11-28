# S4. Notch placement

Date: 2026-11-27. Status: decided.

## Decision

Electron can place a window over the menu bar, beside the notch. Build the notch view as an Electron window. The Swift fallback is not needed.

Use these window options:

```js
const win = new BrowserWindow({
	type: 'panel',
	frame: false,
	transparent: true,
	hasShadow: false,
	resizable: false,
	movable: false,
	focusable: false,
	roundedCorners: false,
	show: false,
});
win.setAlwaysOnTop(true, 'status');
win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
win.setBounds({ x, y: display.bounds.y, width, height });
win.showInactive();
```

Two options carry the result:

- The level must be `status` or higher. At `floating` or with no level, macOS moves the window from y=0 to y=39, below the menu bar.
- The type must be `panel`, or `skipTransformProcessType` must be `false`. A plain window with `skipTransformProcessType: true` does not follow you into a full-screen Space.

`panel` with `status` is the lowest level that works, so it covers the menu bar and nothing above it.

## Question

Can an Electron window sit over the menu bar area around the notch, and stay there across Spaces?

## Setup

- MacBook Pro with Apple M5 Pro, built-in display 1800 x 1169 points at 2x, macOS 26.7.3, Electron 45.5.0.
- `NSScreen` reports a notch 220 points wide, from x=790 to x=1010, and 38 points high. The menu bar is 39 points high.
- The test window is a magenta bar of 520 x 38 points at x=640, y=0. It leaves 150 points on each side of the notch.

## Method

`spikes/s4/main.js` opens one window per variant. For each variant it records four observations:

- The bounds that Electron reports with `getBounds()`.
- The bounds, the layer, and the on-screen flag that the window server reports through `CGWindowListCopyWindowInfo`.
- The Spaces that hold the window, from the private call `CGSCopySpacesForWindows`.
- A screenshot of the top 80 points of the display, and the color of one pixel on each side of the notch.

With `FS=1`, the script then opens a second window of its own in full screen. Full screen creates a new Space. The script repeats the observations in the new Space and again after it leaves full screen.

## Results

### Placement on the desktop Space

All 11 variants ran with `skipTransformProcessType: true`. Source: `spikes/s4/out/run-desktop.jsonl`.

| Type | Level | Layer | y that macOS gave | Drawn beside the notch |
| --- | --- | --- | --- | --- |
| plain | none | 0 | 39 | no |
| plain | `floating` | 3 | 39 | no |
| plain | `status` | 25 | 0 | yes |
| plain | `pop-up-menu` | 101 | 0 | yes |
| plain | `screen-saver` | 1000 | 0 | yes |
| panel | `floating` | 3 | 39 | no |
| panel | `status` | 25 | 0 | yes |
| panel | `pop-up-menu` | 101 | 0 | yes |
| panel | `screen-saver` | 1000 | 0 | yes |

`enableLargerThanScreen: true` with `screen-saver` gave the same result as without it, for both types. The option is not needed.

The menu bar is on layer 24. A window on layer 25 or above is drawn over the menu bar, and macOS does not move it. See `spikes/s4/out/desktop/shot-panel_status.png` for the bar over the menu bar, and `shot-panel_floating.png` for the clamped case.

### Staying across Spaces

Four variants ran with `FS=1`. Sources: `spikes/s4/out/run-fs-transform0.jsonl` and `run-fs-transform1.jsonl`.

| Type | Level | `skipTransformProcessType` | In the full-screen Space | Visible there at y=0 |
| --- | --- | --- | --- | --- |
| plain | `status` | true | no | no |
| plain | `screen-saver` | true | no | no |
| panel | `status` | true | yes | yes |
| panel | `screen-saver` | true | yes | yes |
| plain | `status` | false | yes | yes |
| plain | `screen-saver` | false | yes | yes |
| panel | `status` | false | yes | yes |
| panel | `screen-saver` | false | yes | yes |

Every variant was back on the desktop Space at y=0 after the script left full screen. See `spikes/s4/out/fs-transform0/shot-panel_status-fullscreen.png`.

## What the spike did not test

- A second regular desktop Space. The built-in display had one desktop Space, so the only Space change tested is the change into a full-screen Space. The window joins Spaces through the same setting in both cases, so the result for a second desktop is inferred.
- A full-screen Space of another app. The full-screen window belonged to the spike itself.
- The area behind the notch. A screenshot shows the whole framebuffer, including the 220 points that the notch hides. The real view must keep its content in the two wings.
- Clicks and keyboard focus on the window. S1 covers both for the pill.
- A display with no notch, and the built-in display when it is not the main display.
- The effect of `skipTransformProcessType: false` on the Dock icon.

## Consequences for the plan

- "After 0.1", item 1: build the notch presentation in `src/main/windows/` as a second presentation of the pill. No native panel in the Swift helper.
- Read the notch geometry from `NSScreen.auxiliaryTopLeftArea` and `NSScreen.auxiliaryTopRightArea`. Electron 45 does not expose them, so the Swift helper needs one command that returns them. The spike read them with `spikes/s4/probe.swift`.
- The pill window in P3 can reuse `panel` with `visibleOnFullScreen`. Compare with the options that S1 records.

## Run the spike again

```sh
cd spikes/s4
npm install
swiftc -O probe.swift -o probe
TAG=desktop ./node_modules/.bin/electron . > out/run-desktop.jsonl
FS=1 TRANSFORM=0 TAG=fs-transform0 ./node_modules/.bin/electron . plain/status panel/status > out/run-fs-transform0.jsonl
python3 summarize.py out/run-desktop.jsonl
```

The `FS=1` run switches the built-in display to a full-screen Space for about 3 seconds per variant. The code in `spikes/s4/` is throwaway.

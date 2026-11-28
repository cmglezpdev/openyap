# S1. Pill window and paste at the cursor

Date: 2026-11-27. Status: decided, with one check open.

## Decision

Paste with a synthetic Command+V from the Swift helper. The Accessibility API fallback is not needed for paste.

Build the pill as an Electron `panel` window with these options:

```js
const win = new BrowserWindow({
	type: 'panel',
	focusable: false,
	frame: false,
	transparent: true,
	hasShadow: false,
	resizable: false,
	skipTaskbar: true,
	show: false,
});
win.setAlwaysOnTop(true, 'screen-saver');
win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
win.showInactive();
```

One check stays open. The spike did not prove that a real mouse click on the pill leaves the keyboard focus in the other app. See [The click check is not settled](#the-click-check-is-not-settled).

## Question

Can a frameless Electron window of type `panel` float above full-screen apps, take clicks without taking keyboard focus, and can the helper paste into the focused app with a synthetic Command+V?

## Setup

- macOS 26.7.3 on Apple Silicon, Electron 45.5.0, Swift 6.4.2.
- `spikes/s1/app/` is a bare Electron app. The `VARIANT` environment variable selects the window options.
- `spikes/s1/tool/main.swift` is the Swift command line tool. It posts Command+V and mouse clicks with `CGEvent`, and reads the frontmost app through the Accessibility API.
- `spikes/s1/run-focus.sh` focuses a TextEdit document, clicks the pill, sends Command+V, and reads the document text.
- `spikes/s1/run-fullscreen.sh` puts Safari in full screen and checks if the pill is on screen.

The spike compared four variants of the window options:

| Variant | Options |
| --- | --- |
| `panel` | `type: 'panel'` |
| `panel-nofocus` | `type: 'panel'`, `focusable: false` |
| `plain-nofocus` | `focusable: false` |
| `plain` | none. This variant is the control. |

## Results

### Paste works

The tool posts key down and key up for virtual key 9 with the Command flag at `.cghidEventTap`. In the six rounds in `spikes/s1/out/focus-matrix.txt`, TextEdit was frontmost in 43 runs. The marker text from the clipboard landed in the document in 42 of them. The one miss has no explanation yet.

Two details decide if the paste arrives:

- The process must stay alive after it posts the events. The tool waits 20 ms between key down and key up and 50 ms before exit. A tool that exits right after `post` loses the paste. The long-lived helper in P5 does not have this problem.
- Post at `.cghidEventTap`. One attempt at `.cgSessionEventTap` did not paste. That is one run, so treat it as a hint.

### The pill stays visible over a full-screen Safari window

`spikes/s1/out/fullscreen.txt` holds the output. The screenshots are `spikes/s1/out/fs-*.png`.

| Variant | `skipTransformProcessType` | Pill over full-screen Safari |
| --- | --- | --- |
| `panel` | `false` | On screen |
| `panel` | `true` | On screen |
| `panel-nofocus` | `true` | On screen |
| `plain-nofocus` | `false` | On screen |
| `plain-nofocus` | `true` | Not on screen |
| `plain` | `true` | Not on screen |

Safari stayed the frontmost app in every run, so `showInactive()` does not take focus.

A plain window appears over a full-screen app only when Electron hides the Dock icon. `setVisibleOnAllWorkspaces` does that by default. A `panel` window does not need it. The Electron source explains why. `ElectronNSPanel` always sets `NSWindowCollectionBehaviorCanJoinAllSpaces` and `NSWindowCollectionBehaviorFullScreenAuxiliary`. OpenYap has a main window and needs its Dock icon, so the pill uses `panel` with `skipTransformProcessType: true`. The S4 spike reached the same result for the notch window.

### The click check is not settled

The synthetic click reaches the pill. The renderer saw the `mousedown` in every run. The synthetic click does not tell us if a real click moves the focus.

The control shows the problem. A real click on a plain window activates its app. The synthetic click activated the `plain` control in some runs and not in others, with the same options. In `spikes/s1/out/matrix-fg.txt` the pill app took focus in 1 of 4 runs for `plain` and in 1 of 4 runs for `panel-nofocus`. In a later series the `plain` control kept TextEdit focused in 10 of 10 runs. Three explanations were tested and ruled out: the process type, the time since the last Electron launch, and an active keyboard event tap. The cause is unknown. Other spikes used the same desktop during the first runs.

The Electron source gives the expected answer. `type: 'panel'` adds `NSWindowStyleMaskNonactivatingPanel`, so a click does not activate the app. `focusable: false` makes `canBecomeKeyWindow` return `NO`, so the window cannot take the key status. The two options together are the recommended set. This is read from the source, not measured.

To settle the check, run `spikes/s1/check-click.sh`, put the caret in a TextEdit document, and click the pill with the mouse. The script prints `PASS` or `FAIL` for each click. If `panel-nofocus` fails, the pill cannot take clicks, and P3 must start a recording from the hotkey and the tray menu only.

The core loop does not depend on this check. A hotkey starts the dictation, and the pill never receives a click on that path.

### Bundle id and window title

The tool reads `kAXFocusedWindowAttribute` and `kAXTitleAttribute` from the app element. It does not need the app to be frontmost. `spikes/s1/out/titles.txt` holds the output.

| App | Bundle id | Focused window title | Usable for the project |
| --- | --- | --- | --- |
| Cursor | `com.todesktop.230313mzl4w4u92` | `README.md — byo-harness` | Yes. The folder name follows the last ` — `. |
| Ghostty | `com.mitchellh.ghostty` | `👻` | No |
| Brave | `com.brave.Browser` | `<page title> - Brave - <profile>` | Page title only |

`kAXDocumentAttribute` on the focused window gives more than the title. Cursor returns the file URL of the open file. Brave returns the URL of the active tab. Ghostty returns nothing. P5 can read both attributes and prefer the document URL.

Not tested: VS Code, Terminal, and a browser chat tab. The three apps were not open, and the session blocked the command that opens and closes them.

### Permissions

No permission prompt appeared. The tool ran as a child of T3 Code, and macOS applied the grants of T3 Code to the tool. `AXIsProcessTrusted`, `CGPreflightPostEventAccess`, and `CGPreflightListenEventAccess` all returned `true`.

The spike therefore does not show which prompts OpenYap triggers. The paste and the title read both need the Accessibility permission. Expect one Accessibility prompt for OpenYap, because the helper is its child process. P5 must confirm that on the packaged app.

An AppleScript command to TextEdit blocked the script until it was stopped. The likely cause is an Automation prompt. The helper must not use Apple Events.

## What this changes in the plan

- P3 uses the window options above.
- P5 keeps the synthetic Command+V. It reads `kAXDocumentAttribute` with the window title for the `DeliveryTarget`.
- The project rules in P5 need a source other than the window title for Ghostty.

## Scratch path

`spikes/s1/` is throwaway code. Do not copy the code into `src/`.

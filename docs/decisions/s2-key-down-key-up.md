# S2. Key down and key up come from a `CGEventTap` in the Swift helper

Date: 2026-11-27. Machine: macOS 26.7.3, Apple Silicon, Swift 6.4.2.

## Decision

The Swift helper reports hotkeys with an active `CGEventTap`. P6 does not need a fallback. It does not use `uiohook-napi`, and it does not fall back to toggle mode with Electron `globalShortcut`.

Use these tap options in P6:

- `tap: .cgSessionEventTap`
- `place: .headInsertEventTap`
- `options: .defaultTap`. A `.listenOnly` tap reports the keys but cannot swallow them.
- Events of interest: `keyDown`, `keyUp`, and `flagsChanged`.

## Evidence

Every run used synthetic key events that `s2tool post` sent with `CGEvent.post(tap: .cghidEventTap)`. Nobody pressed a physical key. See [What is not verified](#what-is-not-verified).

Each row is 5 presses of Option+D held for 600 ms into a focused TextEdit document. Each press includes 8 or 9 simulated repeat events. The tool read the document text back through the Accessibility API.

| Variant | `down` lines | `up` lines | TextEdit text | Result |
| --- | --- | --- | --- | --- |
| No tap, the control | none | none | `∂∂∂∂∂∂∂∂∂` | The test can see a leaked `∂`. |
| Session tap, `.defaultTap` | 5 | 5 | empty | Pass |
| HID tap, `.defaultTap` | 5 | 5 | empty | Pass |
| Session tap, `.listenOnly` | 5 | 5 | `∂∂∂∂` | Reports, cannot swallow |
| Session tap, Option released before D | 5 | 5 | empty | Pass |

The tap swallowed 40 repeat events in each passing row, and 45 in the last row. The lines alternated `down`, `up` in every run. The raw output of the four tap rows is in `spikes/s2/out/run.txt`. The control row ran separately and its output was not saved. To repeat it, run `./run.sh control`.

### Delay

The delay from the event timestamp to the `down` line read by a Node parent process is far below the 50 ms limit.

- Complete rounds: 7, with 60 presses each, 420 presses in total. Four rounds used the session tap and three used the HID tap, alternated.
- Median per round: 0.31 ms to 0.46 ms.
- 95th percentile per round: 1.2 ms to 3.8 ms.
- Slowest press of the 420: 13.0 ms.
- The session tap and the HID tap show no measurable difference. Their ranges overlap.
- Every complete round delivered 60 `down` and 60 `up` lines.

Three other rounds stopped before the first press, because the S1 spike took the focus and the safety check in `s2tool post` refused to type into another app. The S1 spike ran on the same machine during these rounds, so the numbers include that load. The raw output is in `spikes/s2/out/latency.txt`.

The number starts at the event timestamp, which the sender sets just before the post. It ends when Node reads the line from the pipe. It includes the tap callback, the `print`, the flush, and the pipe. It does not include the time from the finger to the HID event, which is the keyboard scan and the USB or Bluetooth report interval. No software choice changes that part, and the fallbacks pay it too. The cause of the slow tail was not profiled. Process scheduling is a guess.

### Permissions

- With both Accessibility and Input Monitoring granted to the parent app, every tap variant is created.
- From `spikes/s2/S2Probe.app`, a fresh bundle with no grant, `CGEvent.tapCreate` returns `nil` for all four combinations of `.listenOnly` or `.defaultTap` with session or HID. The call does not crash and shows no prompt. The output is in `spikes/s2/out/probe.txt`.

These two results do not show which single permission is enough. The common description is that a tap that modifies events needs Accessibility and a listen-only tap needs Input Monitoring. This spike did not test that claim and did not check it against the Apple documentation. If the claim holds, the helper needs Accessibility only, which P5 already requests for paste.

## Rules for P6

The spike found these rules. Each one is in `spikes/s2/main.swift`.

1. After the tap swallows the D key down, it must swallow every repeat of D and the D key up, even if Option is already released. Otherwise the app receives a plain `d`.
2. Emit `up` at the first of two events: the D key up, or the `flagsChanged` event that drops Option. Emit it once.
3. Never swallow a `flagsChanged` event. Other apps need the modifier state.
4. When the callback receives `tapDisabledByTimeout` or `tapDisabledByUserInput`, enable the tap again. Neither event occurred in these runs.
5. Keep the callback to a comparison and one line of output. An active tap holds every key event of the session until its callback returns.
6. The tap matches key code 2, which is the physical position of D on an ANSI layout. On a Dvorak layout that key types another letter. The shortcut recorder in P6 must store a key code and show the letter of the current layout.
7. Stop the helper with a signal that it handles. During the spike, a tap process that ignored `SIGTERM` kept the swallow active until `kill -9`.

Right Option alone, the default hold shortcut in the plan, reaches the tap as `flagsChanged` with key code 61. One synthetic press printed key code 61 with the Option flag set, then cleared. No character exists to swallow in that case.

## What is not verified

- A physical key press. To confirm, run `./s2tool tap` in `spikes/s2/`, focus TextEdit, and hold Option+D. Expect one `down`, one `up` on release, and no `∂`.
- Which single permission is enough. To confirm, grant only Accessibility to `S2Probe.app` in System Settings, then run `open -W S2Probe.app --args probe --out /tmp/probe.txt` and read the file. Expect `defaultTap` to report `ok`.
- Secure input. While a password field has the focus, macOS hides key events from event taps. The hotkey will not fire there. No option removes this limit.

## Throwaway code

`spikes/s2/` is a prototype. P6 writes the helper code again and does not copy the spike.

- `main.swift` builds to `s2tool` with `swiftc -O main.swift -o s2tool`.
- `run.sh` runs the five variants of the table.
- `latency.sh` and `consumer.mjs` run the delay rounds.

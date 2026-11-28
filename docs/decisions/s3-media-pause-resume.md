# S3. Media pause and resume use MediaRemote, not the CoreAudio flag and the play key

Date: 2026-11-27. Machine: macOS 26.7.3, Apple Silicon, Swift 6.4.2. Status: decided.

## Decision

The Swift helper can detect playing media and can pause and resume it on macOS 26. P7 does not need the mute fallback.

The candidate in the plan fails. The CoreAudio per-process output flag with the play key starts media that the user paused. Use this design in P7:

1. **Detect.** Read `MRNowPlayingRequest.localIsPlaying` from the private MediaRemote framework. Make the call in a `/usr/bin/osascript -l JavaScript` child process. The same call inside the helper binary always returns `false`.
2. **Pause.** If the read says `true`, call `MRMediaRemoteSendCommand(1, nil)` in the helper and remember that OpenYap paused. If the read says `false`, send nothing.
3. **Resume.** If OpenYap paused, call `MRMediaRemoteSendCommand(0, nil)`. If OpenYap paused nothing, send nothing.

Command `1` is a discrete pause and command `0` is a discrete play. Neither one is a toggle, so a wrong reading cannot turn a pause into a play.

Two details matter in the helper:

- `MRMediaRemoteSendCommand` returns before the command is sent. A process that exits at once drops the command. The spike tool waits 150 ms. The helper is a long-lived process, so it needs no wait.
- A second pause while OpenYap already paused is a no-op. Chained recordings then produce one pause and one resume.

## Evidence

The tool is `spikes/s3/media`. Its `--detect` and `--via` flags switch between the variants, so each row below is one command.

Ground truth came from outside the tool in every scenario except YouTube:

- Music: `player state` and `player position` through AppleScript.
- Browser audio: `audio.paused` and `audio.currentTime` of a local page, read through the Chrome DevTools Protocol in a Brave window with a separate profile.
- YouTube: the CoreAudio output flag of the Brave audio process. YouTube refuses to play in a new profile, so the page state of the real profile was not readable.

### The three scenarios on the chosen design

| Scenario | Before | After `pause` | After `resume` | Result |
| --- | --- | --- | --- | --- |
| YouTube in Brave | Brave audio output on | Brave audio output off | Brave audio output on again | Pass |
| Music | `playing @3.1` | `paused @4.1`, same position 2 s later | `playing @5.5`, then `@7.7` | Pass |
| Local browser audio | `paused: false` | `paused: true` | `paused: false` | Pass |
| Nothing playing | no audio output, Music not running | no command sent | no command sent, no audio output, Music not running | Pass |
| User paused Music by hand, then dictates | `paused @7.9` | no command sent | no command sent, `paused @7.9` | Pass |
| A second `pause` during the first | paused by OpenYap | no-op | one resume | Pass |

Spotify is not installed on this machine. Music covers the native player scenario.

### The detection variants

Each variant was read while audio played, and again right after a pause.

| Variant | Reads playing | Reads paused | Verdict |
| --- | --- | --- | --- |
| `MRNowPlayingRequest.localIsPlaying` through `osascript` | `true` | `false` at once | Correct. Chosen. |
| The same call inside the helper binary | `false` | `false` | Blocked. It returns the client bundle id but never the playing state. |
| `MRMediaRemoteGetNowPlayingApplicationIsPlaying`, the older C function, inside the helper binary | `false`, pid `0` | `false` | Blocked. |
| CoreAudio `kAudioProcessPropertyIsRunningOutput` | `true` | `true` for 5 s to 10 s more | Wrong after a pause. Also `true` for system sounds, `afplay`, and the T3 Code notification sound. |
| CoreAudio `kAudioDevicePropertyDeviceIsRunningSomewhere` | `true` | same lag | The same faults, with no process name. |

### Why the candidate in the plan fails

The play key is a toggle. If detection says "playing" when the media is paused, the key starts the media. That happened in three runs with `--detect coreaudio --via key`:

| State before `pause` | CoreAudio reading | Effect of `pause` |
| --- | --- | --- |
| Browser audio, paused 0.5 s earlier | playing | `paused: true` became `paused: false` |
| Music, paused 0.5 s earlier | playing | `paused @7.9` became `playing @9.1` |
| Browser audio paused, `afplay` making a sound | playing | `paused: true` became `paused: false` |

The same flag also breaks verification. After a correct pause of browser audio, the flag stayed on for 10 s. A resume that checks the flag first would skip every recording shorter than 10 s.

### The command variants

| Variant | Pause | Resume | Notes |
| --- | --- | --- | --- |
| `MRMediaRemoteSendCommand` in the helper binary | works | works | Discrete. Chosen. |
| `MRMediaRemoteSendCommand` through `osascript` | works | works | Not needed. The helper binary can send. |
| Play key, `NX_KEYTYPE_PLAY` through `CGEvent` | works | works | A toggle. Needs the Accessibility permission. |
| Mute the default output device, the fallback in the plan | mutes | restores | The media keeps playing while muted. |

### Timing

- The `osascript` read took 104 ms to 131 ms in about 15 runs. Process start dominates that time.
- The page received its `pause` event 2 ms after the tool sent the command. This number is one sample.
- A pause then costs about 135 ms from request to silence, measured in parts and not end to end. The P7 limit is 300 ms.

## Risks

- **MediaRemote is a private framework.** Apple blocked reads for unsigned callers in macOS 15.4. The `osascript` route works on macOS 26.7.3 because `osascript` is an Apple binary. Apple can close the route in any update.
- **If the route closes, the read returns `false`.** OpenYap then pauses nothing. This failure is silent and harmless. P7 needs a check that reports it, for example a line in the diagnostics page.
- **The Mac App Store rejects private frameworks.** The plan ships a dmg, so this does not block 0.1.

If the `osascript` read stops working, use these in order:

1. Combine two signals that still work in the helper binary. Take the now-playing client bundle id from `MRNowPlayingRequest.localNowPlayingPlayerPath`. Treat the media as playing only if a CoreAudio process of that app has running output. Keep the discrete commands. The 5 s to 10 s lag after a pause remains, so a resume can start media that the user paused just before the dictation.
2. Mute the output during the recording and restore the previous mute state after.

## What is not verified

- Spotify. It is not installed here.
- A machine with no now-playing client at all, such as after a restart. Brave held a paused session during every "nothing playing" run. The chosen design sends nothing when the read says `false`, so this case only matters for the read itself.
- Two players at once. The command goes to the now-playing client, which is the app that played last.
- A call in Zoom or in a browser tab. The read may or may not report a call as playing.
- The helper as a signed, hardened binary started by Electron. The spike binary is ad hoc signed and ran from a terminal that already had the Accessibility permission. No permission prompt appeared. The inference is that the MediaRemote path needs no permission, because it posts no events.
- The end-to-end time from a hotkey press to silence.
- Other macOS versions. Only 26.7.3 was tested.

## How to run the spike again

```sh
cd spikes/s3
./build.sh
./media status
./media pause
./media resume
./media pause --detect coreaudio --via key
./media watch --secs 20
```

`status` prints every detection variant side by side. `watch` prints each change of the CoreAudio output flag with a timestamp. The tool keeps its "paused by us" state in `$TMPDIR/openyap-s3-state.json`.

The code in `spikes/s3/` is throwaway. P7 writes the helper command again from this record.

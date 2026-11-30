---
name: verify-dictation-pipeline
description: Exhaustively check OpenYap's dictation pipeline (the session reducer, createDictation, and the recorder) so that dictations are pasted in spoken order, once, with their own text, and the pill never gets stuck. Use before finishing any change to src/main/dictation/reducer.ts, dictation.ts, or recorder.ts, or when a bug report mentions out-of-order, duplicated, missing, or stuck dictations.
---

# Verify the dictation pipeline

A user can start a second dictation while the first is still with the provider, and the provider can answer in any order. OpenYap promises that the text still lands in the order it was spoken. This skill checks that promise, and eight related ones, in every order of events, not only the orders a test author wrote down.

Run it from the repo root:

```sh
node .claude/skills/verify-dictation-pipeline/check.mjs
```

It needs Node 24 and nothing else: no install, no build. It takes about 11 seconds and exits 0 on `PASS`, 1 on `FAIL`.

## When a change touches the verified code

The check covers these files. `coverage.json` holds the same list, with the git blob id each file had when the check was last confirmed to describe it.

| File | What the check exercises |
| --- | --- |
| `src/main/dictation/reducer.ts` | `transition`, `nextDeliverable`, and every session state change |
| `src/main/dictation/dictation.ts` | `createDictation`: `start`, `stop`, `cancel`, `close`, `dispatch`, `process`, `deliver` |
| `src/main/dictation/recorder.ts` | `createRecorder`: `toggle`, `cancel`, `captureFinished`, `captureFailed` and the capture phase |

A blob id depends only on the content of the file, so it stays valid after a squash merge. `git diff <blob id> <file>` shows what changed since then.

Run the check when your diff touches any of the three files. Also run it when you change `Session` in `src/shared/session.ts`, because the reducer builds those states. The first output line tells you whether a covered file differs from its recorded blob id.

## What is checked

Each property is a promise to the user. The harm is what the user sees when it breaks.

| Property | Promise | Harm when broken |
| --- | --- | --- |
| `SpokenOrder` | A dictation is pasted only after every earlier one has been pasted, cancelled or failed. | Sentences land in the document in the wrong order. |
| `OnePasteAtATime` | A paste starts only after the previous paste has finished. | Two pastes share the clipboard and one text replaces the other. |
| `PasteOnce` | A dictation is pasted at most once. | The same sentence appears twice. |
| `OwnText` | A dictation is pasted with its own cleaned text, or its own raw transcript when cleanup failed. | The wrong or an unclean text is pasted. |
| `OwnAudio` | A dictation is transcribed once, from its own recording, never after it was cancelled. | The user pays for and receives a transcript of the wrong audio. |
| `NothingStuck` | When every provider, paste and save has answered, no dictation is left half way, and quitting does not hang. | A dictation never arrives and holds back every later one. |
| `PillStaysUsable` | Clicking the pill always starts a recording when none is running, or stops the one that is. | The pill ignores clicks until the app restarts. |
| `NoPasteAfterClose` | No new paste starts after the app begins to quit. | Text is pasted into another app while OpenYap is closing. |
| `NoInternalError` | The pipeline never throws and never rejects its own event. | A dictation is silently lost. |

## How it works

`check.mjs` is a small model checker that runs the real code. It imports the three TypeScript files as they are and gives them fake `transcribe`, `clean`, `deliver`, `saveAudio` and `sendCommand` functions that it controls. It then tries every possible next step from every reachable state, breadth first:

- The user clicks the pill (`recorder.toggle`) or cancels (`recorder.cancel`).
- The pill window sends `captureFinished` or `captureFailed` for any dictation started so far, including late and repeated messages.
- A pending audio save, transcription, cleanup or paste succeeds or fails. A transcription or cleanup can also return empty text.
- The app begins to quit (`dictation.close`).

After each step it lets all promise callbacks run, then checks the nine properties. There is no separate model to keep in step with the code. What the check treats as one step is one synchronous run of the code up to its next `await`.

No formal verifier runs on TypeScript, and a TLA+ model would be a second copy of the reducer that can drift from it. This pipeline is small, has no I/O of its own, and takes its dependencies as arguments, so every order can be run on the code itself.

## Bounds and assumptions

- **Bound:** up to 3 dictations by default, in every order of the steps above (5376 states). `--sessions 4` raises it to 59322 states and takes about 3.5 minutes; it passed on the recorded files. A pass says nothing about bugs that need more dictations than the bound.
- **One step at a time:** each step finishes its promise callbacks before the next step starts. In the app, two replies can arrive in one tick. Their callbacks still run one after the other, so this covers them as long as the covered code awaits only the injected functions.
- **Every reply arrives:** `NothingStuck` assumes each provider call, paste and save eventually answers, and that the pill window answers each stop command. A provider that never answers is out of scope.
- **Fakes at the edges:** real transcription, cleanup, clipboard handling, the Swift helper, audio files and IPC are replaced. The check does not cover `src/main/pipeline.ts`, `src/main/platform/deliverer.ts`, `src/main/capture-controller.ts`, `src/main/hotkey-session.ts`, or the renderer.
- **Clicks only:** the Hold hotkey path reaches the recorder through `start`, `stop(id)` and `cancel(id)`. The check drives `toggle` and `cancel()`, which run the same recorder code but not the hotkey timing rules.

## Reading a failure

A failure names the property, says what happened, and lists the shortest sequence of steps that leads to it:

```
BROKEN  SpokenOrder: A dictation is pasted only after every earlier dictation has been pasted, cancelled or failed.
What happened: dictation 2 was pasted while dictation 1 was still cleaning.
Shortest sequence of steps (dictation states after each step in brackets):
  1. The user clicks the pill.  [1:recording]
  2. The user clicks the pill.  [1:recording]
  3. The pill window sends the finished audio of dictation 1.  [1:recording]
  4. The audio of dictation 1 is saved.  [1:transcribing]
  ...
```

The brackets show each dictation's state from `dictation.getState()` after the step. A second click leaves the dictation in `recording` because the session only moves to `transcribing` once the audio is saved.

Decide which of three cases you have:

1. **A real bug in your change.** The steps are possible in the app and the outcome is the harm in the table. Fix the code. Do not edit the property.
2. **An intended behavior change.** You meant to change a promise, for example to allow pasting out of order. Tell the user which property the change breaks, in the table's words, and get their agreement before you edit `properties` and the matching check inside `createWorld` in `check.mjs`.
3. **A checker error.** A step in the list cannot happen in the app, or the fake functions no longer match how the code calls them, for example after a renamed dependency or a new argument. Fix `check.mjs`, then run the broken-variant check below.

A failure on unchanged code is a finding. Report it with the step list. Do not weaken the property to make it pass, and do not change product code unless the user asks.

## Checking that the check can still fail

```sh
node .claude/skills/verify-dictation-pipeline/check.mjs --mutants
```

This copies the three files to a temporary folder ten times, breaks one thing in each copy, and requires the check to report the matching property. It takes under a second and changes nothing in the repo.

- `CAUGHT` means the property still detects its break.
- `MISSED` means the check ran and did not report the property. The check has lost its teeth. Fix `check.mjs` before you trust a `PASS`.
- `STALE` means the source lines the variant edits are gone. Update that entry's `from` and `to` in the `mutants` list so it breaks the same behavior in the new code.

## When the covered code changed

1. Run the check. Handle a failure as described above.
2. Run it with `--mutants`. Fix every `MISSED` and `STALE` line.
3. Read your diff against the "How it works" list. If the change adds a way for events to arrive (a new command on the recorder, a new dependency, a new session state, a new async step), add it to `world.enabled` and `world.apply` in `check.mjs`, and add a property and a variant when it carries a new promise.
4. Only then set the changed files in `coverage.json` to the output of `git hash-object <file>`, in the same pull request as the change, and update the state count in this file. A new blob id says that someone confirmed the check describes that version of the file. Do not record one for a change you have not read.

When covered code changed in the past without this check being rerun, use `/pstack:maintain-formal-verification-skill`.

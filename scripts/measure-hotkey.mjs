import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { expect } from '@playwright/test'
import { harness } from './paste-harness.mjs'

const count = Number(process.env.OPENYAP_PERF_RUNS ?? 20)

if (!Number.isInteger(count) || count < 20)
  throw new Error('OPENYAP_PERF_RUNS must be an integer of at least 20')

console.log(execFileSync('uptime', { encoding: 'utf8' }).trim())

console.log(
  `Logical cores: ${execFileSync('sysctl', ['-n', 'hw.logicalcpu'], { encoding: 'utf8' }).trim()}`,
)

console.log(
  'Claim: key down to the recording state stays below 100 ms across at least 20 Option+D presses.',
)

console.log(
  'Start: the CGEvent timestamp of the key down, which the sender sets just before it posts the event. The helper moves it onto the process.hrtime clock, and src/main/platform/macos.ts places performance.mark(openyap:hotkey:toggle:down) at that time.',
)

console.log(
  'End: performance.mark(openyap:recording:<session id>) in src/main/capture/capture.ts, on the first synchronous publication of the recording state.',
)

console.log(
  'Included: HID event delivery to the tap, the tap callback and match, the helper stdout writer queue, the pipe, readline and zod parsing in main, the toggle state machine, dictation.start and the reducer.',
)

console.log(
  'Excluded: the keyboard scan and USB or Bluetooth report before the HID event exists, the IPC to the pill, getUserMedia and MediaRecorder start, and the pill render. No software choice changes the first, and the second group is audio start, not the session state.',
)

console.log(
  'Split: segment A runs from the event timestamp to the line parsed in main, segment B from there to the recording state. Both use the Electron main process performance clock.',
)

console.log(
  'Release Swift helper, built unpackaged Electron app, warm helper, synthetic HID events from scripts/paste-accessibility.swift, Chromium fake microphone. A threshold check, no speedup claim or profiled limiter.',
)

let h
const total = []
const eventToMain = []
const mainToState = []
let failures = 0

try {
  h = await harness('textedit', { rawText: 'Measured hotkey.\n' })
  await h.focus()

  for (let index = 0; index < count; index++) {
    await h.ax('post', 'd:58:o', 'w:20', 'd:2:o', 'w:40', 'u:2:o', 'w:20', 'u:58:-')

    await expect
      .poll(() => h.pill.evaluate(() => window.pasteSessions.at(-1)?.state))
      .toBe('recording')

    const id = await h.pill.evaluate(() => window.pasteSessions.at(-1).id)

    const timing = await h.app.evaluate((_electron, name) => {
      const hotkey = performance.getEntriesByName('openyap:hotkey:toggle:down').at(-1)
      const state = performance.getEntriesByName(`openyap:recording:${name}`).at(-1)

      return { event: hotkey.startTime, received: hotkey.detail.receivedAt, state: state.startTime }
    }, id)

    const run = {
      total: timing.state - timing.event,
      a: timing.received - timing.event,
      b: timing.state - timing.received,
    }

    if (!Object.values(run).every(Number.isFinite) || run.a < 0 || run.b < 0)
      throw new Error(`Invalid interval ${JSON.stringify(run)}`)

    total.push(run.total)
    eventToMain.push(run.a)
    mainToState.push(run.b)

    console.log(
      `Run ${index + 1}/${count}: ${run.total.toFixed(3)} ms (event to main ${run.a.toFixed(3)}, main to recording ${run.b.toFixed(3)})`,
    )

    await h.pill.evaluate(() => {
      window.openyap.cancel()
    })

    await expect
      .poll(() => h.pill.evaluate(() => window.pasteSessions.at(-1)?.state))
      .toBe('cancelled')
  }

  assert.equal(
    h.server.requests.filter((request) => request.path.endsWith('/audio/transcriptions')).length,
    0,
  )

  assert.equal((await h.read()).text, '', 'Option+D must leave no character in TextEdit')

  const stats = (values) => {
    const sorted = [...values].sort((a, b) => a - b)
    const middle = Math.floor(sorted.length / 2)

    return {
      median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
      min: sorted[0],
      max: sorted.at(-1),
    }
  }

  console.log(`key-down-to-recording ms: ${JSON.stringify(stats(total))}`)

  console.log(
    `segment A, event timestamp to line parsed in main, ms: ${JSON.stringify(stats(eventToMain))}`,
  )

  console.log(
    `segment B, line parsed in main to recording state, ms: ${JSON.stringify(stats(mainToState))}`,
  )

  if (stats(total).max > 100) throw new Error('Key down to recording exceeded 100 ms')
} catch (error) {
  failures++
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  console.log(`Verified presses: ${total.length}/${count}; failures: ${failures}`)
  if (h) await h.close()
}

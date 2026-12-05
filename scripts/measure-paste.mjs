import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { harness } from './paste-harness.mjs'

const count = Number(process.env.OPENYAP_PERF_RUNS ?? 20)

if (!Number.isInteger(count) || count < 20)
  throw new Error('OPENYAP_PERF_RUNS must be an integer of at least 20')

console.log(execFileSync('uptime', { encoding: 'utf8' }).trim())

console.log(
  `Logical cores: ${execFileSync('sysctl', ['-n', 'hw.logicalcpu'], { encoding: 'utf8' }).trim()}`,
)

console.log(
  'Claim: ready-to-helper-reply remains below 100 ms across at least 20 real TextEdit pastes.',
)

console.log(
  'Start timestamp: performance.mark(openyap:ready:<session id>) in src/main/capture/capture.ts, on the first synchronous publication of ready, before delivery starts.',
)

console.log(
  "End timestamp: performance.mark(openyap:paste-reply) in src/main/platform/macos.ts, immediately after the validated helper paste reply resolves. The helper replies when the target first reads the dictation from the pasteboard (or at its 1000 ms cap), after Command+V key up, so the interval now includes the target's read.",
)

console.log(
  'Both timestamps use the Electron main process performance clock. Provider latency, audio capture, clipboard restoration and AX verification are outside this interval.',
)

console.log(
  'Release Swift helper, built unpackaged Electron app, warm helper, sequential sessions, real TextEdit and fake audio device/local provider. The helper deliberately waits 20 ms between key down/up. This is a threshold check, no speedup claim or profiled limiter.',
)

let h
const times = []
const endToEnd = []
let failures = 0

try {
  const text = 'Measured paste.\n'

  h = await harness('textedit', { rawText: text })

  for (let index = 0; index < count; index++) {
    const recording = await h.record()
    const sessions = await h.delivered(index + 1)

    endToEnd.push(performance.now() - recording.stopAt)

    const document = await h.read()

    if (sessions[index].target.bundleId !== h.target.bundleId)
      console.log(`Target mismatch: ${JSON.stringify({ document, sessions })}`)

    assert.equal(sessions[index].target.bundleId, h.target.bundleId)
    assert.equal(sessions[index].target.windowTitle, h.target.title)
    if (document.text !== text.repeat(index + 1))
      console.log(`Paste mismatch: ${JSON.stringify({ document, sessions })}`)

    assert.equal(document.text, text.repeat(index + 1))
    assert.equal(await h.clipboard(), h.marker)

    const timing = await h.app.evaluate((_electron, id) => {
      const ready = performance.getEntriesByName(`openyap:ready:${id}`).at(-1)?.startTime
      const reply = performance.getEntriesByName('openyap:paste-reply').at(-1)?.startTime

      return reply - ready
    }, sessions[index].id)

    if (!Number.isFinite(timing) || timing < 20) throw new Error(`Invalid paste interval ${timing}`)

    times.push(timing)

    console.log(
      `Run ${index + 1}/${count}: ${timing.toFixed(3)} ms; TextEdit content and clipboard verified`,
    )
  }

  const sorted = [...times].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)

  console.log(
    `ready-to-helper-reply ms: ${JSON.stringify({ median: count % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2, min: sorted[0], max: sorted.at(-1) })}`,
  )

  const userPath = [...endToEnd].sort((a, b) => a - b)

  console.log(
    `stop-intent-to-delivered-observation ms, includes runner IPC/polling and local fake provider: ${JSON.stringify({ median: count % 2 ? userPath[middle] : (userPath[middle - 1] + userPath[middle]) / 2, min: userPath[0], max: userPath.at(-1) })}`,
  )

  assert.equal(h.server.completedTranscriptions.length, count)
  if (sorted.at(-1) > 100) throw new Error('Ready-to-helper-reply exceeded 100 ms')
} catch (error) {
  failures++
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  console.log(`Verified pastes: ${times.length}/${count}; failures: ${failures}`)
  if (h) await h.close()
}

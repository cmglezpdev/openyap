import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { expect } from '@playwright/test'
import { harness } from './paste-harness.mjs'

const count = Number(process.env.OPENYAP_PERF_RUNS ?? 20)

if (!Number.isInteger(count) || count < 20)
  throw new Error('OPENYAP_PERF_RUNS must be an integer of at least 20')

const music = (command) =>
  execFileSync('/usr/bin/osascript', ['-e', `tell application "Music" to ${command}`], {
    encoding: 'utf8',
  }).trim()

const play = () =>
  music(
    `play track ${JSON.stringify(process.env.OPENYAP_MEDIA_TRACK ?? 'spike')} of library playlist 1`,
  )

const state = () => music('get player state as string')

const original = {
  state: state(),
  position: Number(music('get player position')),
  track: state() === 'stopped' ? null : music('get persistent ID of current track'),
}

console.log(execFileSync('uptime', { encoding: 'utf8' }).trim())

console.log(
  `Logical cores: ${execFileSync('sysctl', ['-n', 'hw.logicalcpu'], { encoding: 'utf8' }).trim()}`,
)

console.log(
  'Claim: key down to the helper pause reply stays below 300 ms across at least 20 real hotkey recordings. This is a proxy, not acoustic silence.',
)

console.log(
  'Start: CGEvent timestamp set immediately before synthetic Option+D key down is posted, translated to the Electron main performance clock by macos.ts.',
)

console.log(
  'End: openyap:media-reply:pause in Electron main after parsing the real helper acknowledgement of MRMediaRemoteSendCommand(1, nil).',
)

console.log(
  'Included: HID delivery, event tap matching, helper stdout queue, pipe and parsing, recording state publication, osascript process launch, MediaRemote read, helper request queue, discrete pause send and reply.',
)

console.log(
  'Excluded: physical keyboard scan, media command delivery after MRMediaRemoteSendCommand returns, output buffering and acoustic silence. Music player state is independently verified paused after each measured reply, outside the timed interval.',
)

console.log(
  'Segments: event to recording; recording to pause request (includes osascript); pause request to helper reply. These counters identify which segment dominates; this is a threshold check, not a speedup or causal profile.',
)

console.log(
  'Release Swift helper, built unpackaged Electron, warm helper, fake microphone, local provider. Recording sounds off. No parallel keyboard or media test.',
)

let h
let failures = 0
const runs = []

try {
  h = await harness('textedit', { rawText: 'Measured media.\n' })

  const page = h.app.windows().find((page) => page !== h.pill)
  const select = page.getByRole('combobox', { name: 'Recording sound' })

  await select.selectOption('off')
  await expect(select).toBeEnabled()

  for (let index = 0; index < count; index++) {
    play()
    await expect.poll(state).toBe('playing')

    const before = await h.app.evaluate(
      () => performance.getEntriesByName('openyap:media-reply:pause').length,
    )

    await h.focus()
    await h.ax('post', 'd:58:o', 'w:20', 'd:2:o', 'w:40', 'u:2:o', 'w:20', 'u:58:-')

    await expect
      .poll(() =>
        h.app.evaluate(() => performance.getEntriesByName('openyap:media-reply:pause').length),
      )
      .toBe(before + 1)

    const timing = await h.app.evaluate(() => {
      const event = performance.getEntriesByName('openyap:hotkey:toggle:down').at(-1).startTime

      const recording = performance
        .getEntriesByType('mark')
        .filter((mark) => mark.name.startsWith('openyap:recording:'))
        .at(-1).startTime

      const send = performance.getEntriesByName('openyap:media-send:pause').at(-1).startTime
      const reply = performance.getEntriesByName('openyap:media-reply:pause').at(-1).startTime

      return {
        total: reply - event,
        eventToRecording: recording - event,
        recordingToSend: send - recording,
        sendToReply: reply - send,
      }
    })

    assert.ok(
      Object.values(timing).every((value) => Number.isFinite(value) && value >= 0),
      `Invalid interval ${JSON.stringify(timing)}`,
    )

    await expect.poll(state).toBe('paused')
    runs.push(timing)

    console.log(
      `Run ${index + 1}/${count}: ${JSON.stringify(timing)} ms; Music paused confirmed outside timed region.`,
    )

    await h.pill.getByRole('button', { name: 'Cancel recording' }).click()
    await expect.poll(state).toBe('playing')
  }

  const stats = (values) => {
    const sorted = [...values].sort((a, b) => a - b)
    const middle = Math.floor(sorted.length / 2)

    return {
      median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
      min: sorted[0],
      max: sorted.at(-1),
    }
  }

  for (const key of Object.keys(runs[0]))
    console.log(`${key} ms: ${JSON.stringify(stats(runs.map((run) => run[key])))}`)

  assert.equal(
    h.server.requests.filter((request) => request.path.endsWith('/audio/transcriptions')).length,
    0,
  )

  assert.equal((await h.read()).text, '')

  assert.ok(
    stats(runs.map((run) => run.total)).max <= 300,
    'Key down to helper pause reply exceeded 300 ms',
  )
} catch (error) {
  failures++
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  console.log(
    `Verified pause replies and paused Music states: ${runs.length}/${count}; failures: ${failures}`,
  )

  try {
    if (h) await h.close()
  } finally {
    if (/^[A-F0-9]{16}$/.test(original.track) && original.state !== 'stopped') {
      music(
        `play (first track of library playlist 1 whose persistent ID is ${JSON.stringify(original.track)})`,
      )

      if (Number.isFinite(original.position)) music(`set player position to ${original.position}`)
    }
    if (original.state !== 'playing') music(original.state === 'paused' ? 'pause' : 'stop')
  }
}

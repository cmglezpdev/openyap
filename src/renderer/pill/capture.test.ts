import { afterEach, expect, test, vi } from 'vitest'
import { intents } from '@shared/ipc'
import type { RecordingSound } from '@shared/sounds'
import { createCapture } from './capture'

const id = intents.captureFailed.parse({ id: crypto.randomUUID(), error: 'fixture' }).id
const otherId = intents.captureFailed.parse({ id: crypto.randomUUID(), error: 'fixture' }).id

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function harness(sound: RecordingSound = 'felt') {
  const play = vi.fn(async () => {})
  const getUserMedia = vi.fn(() => new Promise<MediaStream>(() => {}))

  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })

  const capture = createCapture(
    { captureFinished: vi.fn(), captureDiscarded: vi.fn(), captureFailed: vi.fn() },
    vi.fn(),
    { selected: () => sound, play },
    () => null,
  )

  return { capture, play, getUserMedia }
}

test('start plays the selected cue before microphone acquisition', () => {
  const h = harness('thock')

  h.capture.command({ type: 'start', id, cue: 'now' })
  expect(h.play).toHaveBeenCalledExactlyOnceWith('thock', 'start')

  expect(h.play.mock.invocationCallOrder[0]).toBeLessThan(
    h.getUserMedia.mock.invocationCallOrder[0] ?? 0,
  )
})

test('stop plays once for the recording in progress, including pending microphone access', () => {
  const h = harness('pop')

  h.capture.command({ type: 'stop', id })
  h.capture.command({ type: 'start', id, cue: 'now' })
  h.capture.command({ type: 'stop', id: otherId })
  h.capture.command({ type: 'stop', id })
  h.capture.command({ type: 'stop', id })

  expect(h.play.mock.calls).toEqual([
    ['pop', 'start'],
    ['pop', 'stop'],
  ])
})

test('cancel plays no cue and later stop commands for that recording are ignored', () => {
  const h = harness()

  h.capture.command({ type: 'start', id, cue: 'now' })
  h.play.mockClear()
  h.capture.command({ type: 'cancel', id, keep: false })
  h.capture.command({ type: 'stop', id })
  expect(h.play).not.toHaveBeenCalled()
})

test('Off plays nothing for start, stop, or cancel', () => {
  const h = harness('off')

  h.capture.command({ type: 'start', id, cue: 'now' })
  h.capture.command({ type: 'stop', id })
  h.capture.command({ type: 'cancel', id, keep: false })
  expect(h.play).not.toHaveBeenCalled()
  expect(h.getUserMedia).toHaveBeenCalledOnce()
})

test('a hold start cue waits out the 200 ms tap window', () => {
  vi.useFakeTimers()

  const h = harness('tick')

  h.capture.command({ type: 'start', id, cue: 'after-hold' })
  vi.advanceTimersByTime(199)
  expect(h.play).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(h.play).toHaveBeenCalledExactlyOnceWith('tick', 'start')
})

test('a hold cancelled inside the tap window never plays a cue', () => {
  vi.useFakeTimers()

  const h = harness()

  h.capture.command({ type: 'start', id, cue: 'after-hold' })
  vi.advanceTimersByTime(150)
  h.capture.command({ type: 'cancel', id, keep: false })
  vi.advanceTimersByTime(1000)
  expect(h.play).not.toHaveBeenCalled()
})

function recordingHarness(microphoneOpens = Promise.resolve()) {
  const play = vi.fn(async () => {})
  const finished = vi.fn()
  const discarded = vi.fn()
  const failed = vi.fn()
  const recorders: FakeRecorder[] = []
  let message: ((event: { data: unknown }) => void) | null = null

  class FakeRecorder {
    state = 'inactive'
    mimeType = 'audio/webm;codecs=opus'
    ondataavailable: ((event: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null
    onstart: (() => void) | null = null
    start() {
      recorders.push(this)
      this.state = 'recording'
      this.onstart?.()
    }

    stop() {
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob(['recorded']) })
      this.onstop?.()
    }
  }

  vi.stubGlobal('MediaRecorder', FakeRecorder)

  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: async () => {
        await microphoneOpens

        return { getTracks: () => [{ stop() {} }] }
      },
    },
  })

  vi.stubGlobal(
    'AudioContext',
    class {
      audioWorklet = { addModule: async () => {} }
      destination = {}
      sampleRate = 48000
      createAnalyser() {
        return { frequencyBinCount: 512, getByteFrequencyData() {} }
      }

      createMediaStreamSource() {
        return {
          connect() {
            return { connect() {} }
          },
        }
      }

      async close() {}
    },
  )

  vi.stubGlobal(
    'AudioWorkletNode',
    class {
      port = {
        set onmessage(value: typeof message) {
          message = value
        },
      }
    },
  )

  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})

  const capture = createCapture(
    { captureFinished: finished, captureDiscarded: discarded, captureFailed: failed },
    () => {},
    { selected: () => 'felt', play },
    () => null,
  )

  return {
    capture,
    play,
    finished,
    discarded,
    failed,
    report: (peak: number) => message?.({ data: peak }),
    ready: () => recorders.length > 0,
    recorders,
  }
}

test('a recording whose meter never reports is submitted instead of rejected as silence', async () => {
  const h = recordingHarness()

  h.capture.command({ type: 'start', id, cue: 'now' })
  await vi.waitFor(() => expect(h.ready()).toBe(true))
  h.capture.command({ type: 'stop', id })
  await vi.waitFor(() => expect(h.finished).toHaveBeenCalledOnce())
  expect(h.failed).not.toHaveBeenCalled()
})

test('a recording with a measured silent peak is rejected', async () => {
  const h = recordingHarness()

  h.capture.command({ type: 'start', id, cue: 'now' })
  await vi.waitFor(() => expect(h.ready()).toBe(true))
  h.report(0)
  h.capture.command({ type: 'stop', id })
  expect(h.failed).toHaveBeenCalledExactlyOnceWith({ id, error: 'No audio detected' })
  expect(h.finished).not.toHaveBeenCalled()
})

test('a recorder stopping on its own reports a disconnected microphone and permits a new recording', async () => {
  const h = recordingHarness()

  try {
    h.capture.command({ type: 'start', id, cue: 'now' })
    await vi.waitFor(() => expect(h.recorders).toHaveLength(1))
    h.recorders[0]?.stop()

    expect(h.failed).toHaveBeenCalledExactlyOnceWith({ id, error: 'Microphone disconnected' })
    expect(h.finished).not.toHaveBeenCalled()

    h.capture.command({ type: 'start', id: otherId, cue: 'now' })
    await vi.waitFor(() => expect(h.recorders).toHaveLength(2))
    h.report(0.5)
    h.capture.command({ type: 'stop', id: otherId })

    await vi.waitFor(() =>
      expect(h.finished).toHaveBeenCalledExactlyOnceWith({
        id: otherId,
        audio: new Uint8Array(Buffer.from('recorded')),
        mimeType: 'audio/webm;codecs=opus',
      }),
    )

    expect(h.failed).toHaveBeenCalledOnce()
  } finally {
    h.capture.dispose()
  }
})

test.each([
  { keep: true, ms: 999, kept: false },
  { keep: true, ms: 1000, kept: true },
  { keep: false, ms: 5000, kept: false },
])(
  'a cancel with keep $keep after $ms ms of recording hands over the audio: $kept',
  async ({ keep, ms, kept }) => {
    const opens = Promise.withResolvers<void>()
    const h = recordingHarness(opens.promise)
    const now = vi.spyOn(performance, 'now').mockReturnValue(0)

    h.capture.command({ type: 'start', id, cue: 'now' })
    // The microphone took 10 s to open, which is not part of the recording.
    now.mockReturnValue(10_000)
    opens.resolve()
    await vi.waitFor(() => expect(h.recorders).toHaveLength(1))
    h.report(0.5)
    h.play.mockClear()
    now.mockReturnValue(10_000 + ms)
    h.capture.command({ type: 'cancel', id, keep })
    expect(h.recorders[0]?.state).toBe('inactive')
    expect(h.play).not.toHaveBeenCalled()

    h.capture.command({ type: 'start', id: otherId, cue: 'now' })
    await vi.waitFor(() => expect(h.recorders).toHaveLength(2))
    h.capture.command({ type: 'stop', id: otherId })

    await vi.waitFor(() =>
      expect(h.finished).toHaveBeenLastCalledWith(expect.objectContaining({ id: otherId })),
    )

    expect(h.finished.mock.calls.map(([input]) => input.id)).toEqual(
      kept ? [id, otherId] : [otherId],
    )

    expect(h.discarded.mock.calls).toEqual(keep && !kept ? [[{ id }]] : [])

    expect(h.failed).not.toHaveBeenCalled()
  },
)

test('a kept cancel rejects a silent recording', async () => {
  const h = recordingHarness()
  const now = vi.spyOn(performance, 'now').mockReturnValue(0)

  h.capture.command({ type: 'start', id, cue: 'now' })
  await vi.waitFor(() => expect(h.recorders).toHaveLength(1))
  h.report(0)
  now.mockReturnValue(1000)
  h.capture.command({ type: 'cancel', id, keep: true })
  expect(h.discarded).toHaveBeenCalledExactlyOnceWith({ id })
  expect(h.failed).not.toHaveBeenCalled()
  expect(h.finished).not.toHaveBeenCalled()
})

test('a kept cancel while the microphone opens records nothing', async () => {
  const opens = Promise.withResolvers<void>()
  const h = recordingHarness(opens.promise)
  const now = vi.spyOn(performance, 'now').mockReturnValue(0)

  h.capture.command({ type: 'start', id, cue: 'now' })
  now.mockReturnValue(5000)
  h.capture.command({ type: 'cancel', id, keep: true })
  expect(h.discarded).toHaveBeenCalledExactlyOnceWith({ id })
  h.capture.command({ type: 'start', id: otherId, cue: 'now' })
  opens.resolve()
  await vi.waitFor(() => expect(h.ready()).toBe(true))
  h.capture.command({ type: 'stop', id: otherId })
  await vi.waitFor(() => expect(h.finished).toHaveBeenCalledOnce())
  expect(h.finished).toHaveBeenCalledWith(expect.objectContaining({ id: otherId }))
  expect(h.recorders).toHaveLength(1)
  expect(h.failed).not.toHaveBeenCalled()
})

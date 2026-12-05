import { afterEach, expect, test, vi } from 'vitest'
import { createDictation } from '@main/dictation/dictation'
import { settingsSchema } from '@shared/settings'
import { createMediaControl, resumeGraceMs, resumeObservationMs } from './media-control'

function setup() {
  vi.useFakeTimers()

  const dictation = createDictation({
    transcribe: async () => 'text',
    clean: async ({ rawText }) => rawText,
    deliver: async () => ({
      bundleId: 'test.app',
      appName: 'Test',
      windowTitle: null,
      project: null,
    }),
  })

  const reads: ReturnType<typeof Promise.withResolvers<boolean>>[] = []

  const platform = {
    mediaPlaying: vi.fn(() => {
      const read = Promise.withResolvers<boolean>()

      reads.push(read)

      return read.promise
    }),
    media: vi.fn(async (_action: 'pause' | 'play') => {}),
  }

  const settings = settingsSchema.parse({})
  const control = createMediaControl({ dictation, platform, settings: { get: () => settings } })

  return {
    dictation,
    platform,
    settings,
    control,
    reads,
    async read(value: boolean, index = reads.length - 1) {
      reads[index]?.resolve(value)
      await Promise.resolve()
      await Promise.resolve()
    },
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

test('two chained recordings produce one pause and one resume', async () => {
  const h = setup()

  h.dictation.start()
  await h.read(true)
  h.dictation.cancel()
  await vi.advanceTimersByTimeAsync(50)
  h.dictation.start()
  await vi.advanceTimersByTimeAsync(resumeGraceMs)
  expect(h.platform.media.mock.calls).toEqual([['pause']])
  expect(h.platform.mediaPlaying).toHaveBeenCalledTimes(1)
  h.dictation.cancel()
  await vi.advanceTimersByTimeAsync(resumeGraceMs - 1)
  expect(h.platform.media.mock.calls).toEqual([['pause']])
  await vi.advanceTimersByTimeAsync(1)
  expect(h.platform.media.mock.calls).toEqual([['pause'], ['play']])
  await h.control.dispose()
})

test('nothing resumes if OpenYap paused nothing', async () => {
  const h = setup()

  h.dictation.start()
  await h.read(false)
  h.dictation.cancel()
  await vi.runAllTimersAsync()
  await h.control.dispose()
  expect(h.platform.media).not.toHaveBeenCalled()
})

test('a read after recording ended and an older read during a newer recording pause nothing', async () => {
  const h = setup()

  h.dictation.start()
  h.dictation.cancel()
  await h.read(true)
  expect(h.platform.media).not.toHaveBeenCalled()
  h.dictation.start()
  h.dictation.cancel()
  h.dictation.start()
  await h.read(true, 1)
  expect(h.platform.media).not.toHaveBeenCalled()
  await h.read(false, 2)
  h.dictation.cancel()
  await h.control.dispose()
  expect(h.platform.media).not.toHaveBeenCalled()
})

test('setting off pauses nothing but a held pause still resumes', async () => {
  const h = setup()

  h.settings.pauseMedia = false
  h.dictation.start()
  h.dictation.cancel()
  expect(h.platform.mediaPlaying).not.toHaveBeenCalled()
  h.settings.pauseMedia = true
  h.dictation.start()
  await h.read(true)
  h.settings.pauseMedia = false
  h.dictation.cancel()
  await vi.advanceTimersByTimeAsync(resumeGraceMs)
  expect(h.platform.media.mock.calls).toEqual([['pause'], ['play']])
  await h.control.dispose()
})

test('turning the setting off during a read prevents a new pause', async () => {
  const h = setup()

  h.dictation.start()
  h.settings.pauseMedia = false
  await h.read(true)
  h.dictation.cancel()
  await h.control.dispose()
  expect(h.platform.media).not.toHaveBeenCalled()
})

test.each(['recording', 'grace'])(
  'dispose resumes a held pause during %s and is idempotent',
  async (phase) => {
    const h = setup()

    h.dictation.start()
    await h.read(true)
    if (phase === 'grace') h.dictation.cancel()

    await h.control.dispose()
    await h.control.dispose()
    h.dictation.start()
    await vi.runAllTimersAsync()
    expect(h.platform.media.mock.calls).toEqual([['pause'], ['play']])
  },
)

test('dispose ignores an in-flight read and waits for a previously sent play', async () => {
  const h = setup()

  h.dictation.start()
  await h.control.dispose()
  await h.read(true)
  expect(h.platform.media).not.toHaveBeenCalled()

  const next = setup()

  next.dictation.start()
  await next.read(true)

  const reply = Promise.withResolvers<void>()

  next.platform.media.mockImplementation(() => reply.promise)
  next.dictation.cancel()
  await vi.advanceTimersByTimeAsync(resumeGraceMs)

  let finished = false

  const done = next.control.dispose().then(() => {
    finished = true
  })

  await Promise.resolve()
  expect(finished).toBe(false)
  reply.resolve()
  await done
  expect(finished).toBe(true)
  expect(next.platform.media.mock.calls).toEqual([['pause'], ['play']])
})

test('a failed send logs and never interrupts dictation or disposal', async () => {
  const h = setup()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})

  h.platform.media.mockRejectedValue(new Error('unavailable'))
  h.dictation.start()
  await h.read(true)
  expect(h.dictation.getState().sessions.at(-1)?.state).toBe('recording')
  h.dictation.cancel()
  await h.control.dispose()
  expect(log).toHaveBeenCalledWith('Media pause failed', expect.any(Error))
  expect(h.platform.media.mock.calls).toEqual([['pause']])
})

test.each(['recording', 'grace', 'timer', 'dispose'])(
  'a rejected pause never plays when its reply arrives during %s',
  async (phase) => {
    const h = setup()

    vi.spyOn(console, 'error').mockImplementation(() => {})

    const pause = Promise.withResolvers<void>()

    h.platform.media.mockImplementation((action) =>
      action === 'pause' ? pause.promise : Promise.resolve(),
    )

    h.dictation.start()
    await h.read(true)
    if (phase !== 'recording') h.dictation.cancel()
    if (phase === 'timer') await vi.advanceTimersByTimeAsync(resumeGraceMs)

    const disposed = phase === 'dispose' ? h.control.dispose() : undefined

    pause.reject(new Error('media-failed'))
    await vi.advanceTimersByTimeAsync(0)
    h.dictation.cancel()
    await vi.advanceTimersByTimeAsync(resumeGraceMs)
    await (disposed ?? h.control.dispose())
    expect(h.platform.media.mock.calls).toEqual([['pause']])
  },
)

test('dispose waits for pause ownership before sending play', async () => {
  const h = setup()
  const pause = Promise.withResolvers<void>()

  h.platform.media.mockImplementation((action) =>
    action === 'pause' ? pause.promise : Promise.resolve(),
  )

  h.dictation.start()
  await h.read(true)

  const done = h.control.dispose()

  expect(h.platform.media.mock.calls).toEqual([['pause']])
  pause.resolve()
  await done
  expect(h.platform.media.mock.calls).toEqual([['pause'], ['play']])
})

test.each(['in-flight', 'acknowledged'])(
  'a new recording pauses without a read after an %s resume',
  async (phase) => {
    const h = setup()
    const play = Promise.withResolvers<void>()

    h.platform.media.mockImplementation((action) =>
      action === 'play' ? play.promise : Promise.resolve(),
    )

    h.dictation.start()
    await h.read(true)
    h.dictation.cancel()
    await vi.advanceTimersByTimeAsync(resumeGraceMs)
    if (phase === 'acknowledged') play.resolve()

    await vi.advanceTimersByTimeAsync(phase === 'in-flight' ? 2000 : 1)
    h.dictation.start()
    expect(h.platform.mediaPlaying).toHaveBeenCalledTimes(1)
    expect(h.platform.media.mock.calls).toEqual([['pause'], ['play'], ['pause']])
    play.resolve()
    await h.control.dispose()
  },
)

test('a recent resume still honors the disabled pause setting', async () => {
  const h = setup()

  h.dictation.start()
  await h.read(true)
  h.dictation.cancel()
  await vi.advanceTimersByTimeAsync(resumeGraceMs)
  h.settings.pauseMedia = false
  h.dictation.start()
  expect(h.platform.mediaPlaying).toHaveBeenCalledTimes(1)
  expect(h.platform.media.mock.calls).toEqual([['pause'], ['play']])
  await h.control.dispose()
})

test('the resume observation window expires and detects manually paused media again', async () => {
  const h = setup()

  h.dictation.start()
  await h.read(true)
  h.dictation.cancel()
  await vi.advanceTimersByTimeAsync(resumeGraceMs + resumeObservationMs)
  h.dictation.start()
  expect(h.platform.mediaPlaying).toHaveBeenCalledTimes(2)
  await h.read(false)
  await h.control.dispose()
  expect(h.platform.media.mock.calls).toEqual([['pause'], ['play']])
})

test('a recording cancels a grace resume still waiting for its pause reply', async () => {
  const h = setup()
  const pause = Promise.withResolvers<void>()

  h.platform.media.mockImplementation((action) =>
    action === 'pause' ? pause.promise : Promise.resolve(),
  )

  h.dictation.start()
  await h.read(true)
  h.dictation.cancel()
  await vi.advanceTimersByTimeAsync(resumeGraceMs)
  h.dictation.start()
  pause.resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.platform.media.mock.calls).toEqual([['pause']])
  await h.control.dispose()
  expect(h.platform.media.mock.calls).toEqual([['pause'], ['play']])
})

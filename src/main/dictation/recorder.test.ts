import { expect, test, vi } from 'vitest'
import { intents } from '@shared/ipc'
import type { CaptureCommand } from '@shared/ipc'
import { createDictation } from './dictation'
import type { Transcriber } from './dictation'
import { createRecorder, recorderTimeouts } from './recorder'

function setup(keepCancelled = false) {
  const dictation = createDictation({
    transcribe: () => new Promise(() => {}),
    clean: async ({ rawText }) => rawText,
    deliver: async () => ({
      bundleId: 'test.app',
      appName: 'Test',
      windowTitle: null,
      project: null,
    }),
  })

  const commands: CaptureCommand[] = []
  const saveAudio = vi.fn(async () => '/recordings/one.webm')
  const errors: string[] = []

  const recorder = createRecorder({
    dictation,
    keepCancelled: () => keepCancelled,
    sendCommand: (command) => {
      commands.push(command)
    },
    saveAudio,
    reportError: (error) => {
      errors.push(error)
    },
    logError: () => {},
  })

  recorder.captureLoaded()
  recorder.toggle()

  const id = dictation.getState().sessions[0]?.id

  if (!id) throw new Error('Recording not started')

  const audio = { id, audio: new Uint8Array([1, 2]), mimeType: 'audio/webm;codecs=opus' as const }

  return { dictation, commands, saveAudio, errors, recorder, id, audio }
}

test('main starts capture and repeated stops wait for exactly one saved audio result', async () => {
  const h = setup()

  expect(h.commands).toEqual([{ type: 'start', id: h.id, cue: 'now' }])
  h.recorder.toggle()
  h.recorder.toggle()

  expect(h.commands).toEqual([
    { type: 'start', id: h.id, cue: 'now' },
    { type: 'stop', id: h.id },
  ])

  expect(h.dictation.getState().sessions[0]?.state).toBe('recording')

  const saving = Promise.withResolvers<string>()

  h.saveAudio.mockReturnValue(saving.promise)

  const finished = h.recorder.captureFinished(h.audio)

  await h.recorder.captureFinished(h.audio)
  h.recorder.toggle()
  expect(h.saveAudio).toHaveBeenCalledTimes(1)
  saving.resolve('/recordings/one.webm')
  await finished

  expect(h.dictation.getState().sessions[0]).toMatchObject({
    state: 'transcribing',
    audioPath: '/recordings/one.webm',
  })

  await h.recorder.captureFinished(h.audio)
  h.recorder.toggle()

  expect(h.dictation.getState().sessions.map((session) => session.state)).toEqual([
    'transcribing',
    'recording',
  ])

  expect(h.saveAudio).toHaveBeenCalledTimes(1)
})

test('unexpected audio and stale failures cannot stop the recording', async () => {
  const h = setup()

  await h.recorder.captureFinished(h.audio)

  const stale = intents.captureFailed.parse({ id: crypto.randomUUID(), error: 'stale' })

  h.recorder.captureFailed(stale)
  expect(h.errors).toEqual([])
  expect(h.saveAudio).not.toHaveBeenCalled()
  expect(h.dictation.getState().sessions[0]?.state).toBe('recording')
  h.recorder.toggle()
  await h.recorder.captureFinished({ ...h.audio, id: stale.id })
  expect(h.saveAudio).not.toHaveBeenCalled()
})

test('capture failure cancels, releases capture, and allows another recording', () => {
  const h = setup()

  h.recorder.captureFailed({ id: h.id, error: 'microphone blocked' })
  expect(h.errors).toEqual(['microphone blocked'])
  expect(h.dictation.getState().sessions[0]?.state).toBe('cancelled')
  expect(h.commands.at(-1)).toEqual({ type: 'cancel', id: h.id, keep: false })
  h.recorder.toggle()
  h.recorder.captureFailed({ id: h.id, error: 'stale' })

  expect(h.dictation.getState().sessions.map((session) => session.state)).toEqual([
    'cancelled',
    'recording',
  ])
})

test('a failed save transcribes the audio in memory and keeps no audio path', async () => {
  const transcribe = vi.fn<Transcriber>(async () => 'kept words')

  const dictation = createDictation({
    transcribe,
    clean: async ({ rawText }) => rawText,
    deliver: async () => ({
      bundleId: 'test.app',
      appName: 'Test',
      windowTitle: null,
      project: null,
    }),
  })

  const recorder = createRecorder({
    dictation,
    keepCancelled: () => false,
    sendCommand: () => {},
    saveAudio: async () => {
      throw new Error('ENOSPC: no space left on device, write')
    },
    reportError: () => {},
    logError: () => {},
  })

  recorder.captureLoaded()

  const id = recorder.start()

  if (!id) throw new Error('Recording not started')

  recorder.stop(id)

  const audio = new Uint8Array([1, 2])

  await recorder.captureFinished({ id, audio, mimeType: 'audio/webm;codecs=opus' })
  await vi.waitFor(() => expect(dictation.getState().sessions[0]?.state).toBe('delivered'))

  expect(transcribe).toHaveBeenCalledWith({ sessionId: id, audioPath: null, audio })

  expect(dictation.getState().sessions[0]).toMatchObject({
    audioPath: null,
    finalText: 'kept words',
  })

  expect(recorder.start()).not.toBeNull()
})

test('a capture failure while the audio is being saved keeps the recording', async () => {
  const h = setup()

  h.recorder.toggle()

  const saving = Promise.withResolvers<string>()

  h.saveAudio.mockReturnValueOnce(saving.promise)

  const result = h.recorder.captureFinished(h.audio)

  h.recorder.captureClosed()
  saving.resolve('/recordings/one.webm')
  await result

  expect(h.errors).toEqual([])
  expect(h.commands.at(-1)).toEqual({ type: 'stop', id: h.id })
  expect(h.dictation.getState().sessions[0]?.state).toBe('transcribing')
  expect(h.recorder.start()).toBeNull()
  h.recorder.captureLoaded()
  expect(h.recorder.start()).not.toBeNull()
})

test('a save that never settles transcribes the audio in memory after the time limit', async () => {
  vi.useFakeTimers()

  const h = setup()

  h.recorder.toggle()
  h.saveAudio.mockReturnValueOnce(new Promise(() => {}))

  const result = h.recorder.captureFinished(h.audio)

  await vi.advanceTimersByTimeAsync(recorderTimeouts.saveMs)
  await result
  vi.useRealTimers()

  expect(h.dictation.getState().sessions[0]).toMatchObject({
    state: 'transcribing',
    audioPath: null,
  })

  expect(h.recorder.start()).not.toBeNull()
})

test('cancel discards capture without saving or transcribing and allows a new recording', async () => {
  const h = setup()

  h.recorder.cancel()
  h.recorder.cancel()

  expect(h.commands).toEqual([
    { type: 'start', id: h.id, cue: 'now' },
    { type: 'cancel', id: h.id, keep: false },
  ])

  expect(h.dictation.getState().sessions[0]?.state).toBe('cancelled')
  await h.recorder.captureFinished(h.audio)
  expect(h.saveAudio).not.toHaveBeenCalled()
  h.recorder.toggle()

  expect(h.dictation.getState().sessions.map((session) => session.state)).toEqual([
    'cancelled',
    'recording',
  ])
})

test.each(['idle', 'recording', 'stopping', 'saving'] as const)(
  'the audio of a kept cancel is saved while the recorder is %s, and changes nothing else',
  async (newer) => {
    const h = setup(true)

    h.recorder.cancel()
    expect(h.commands.at(-1)).toEqual({ type: 'cancel', id: h.id, keep: true })
    if (newer !== 'idle') h.recorder.toggle()
    if (newer === 'stopping' || newer === 'saving') h.recorder.toggle()

    const next = h.dictation.getState().sessions[1]
    const saving = Promise.withResolvers<string>()
    let finished: Promise<void> | undefined

    if (next && newer === 'saving') {
      h.saveAudio.mockReturnValueOnce(saving.promise)
      finished = h.recorder.captureFinished({ ...h.audio, id: next.id })
    }

    const before = h.commands.length

    await h.recorder.captureFinished(h.audio)
    await h.recorder.captureFinished(h.audio)
    expect(h.saveAudio).toHaveBeenCalledTimes(newer === 'saving' ? 2 : 1)
    expect(h.saveAudio).toHaveBeenLastCalledWith(h.audio)
    expect(h.commands).toHaveLength(before)

    expect(h.dictation.getState().sessions).toEqual([
      expect.objectContaining({
        id: h.id,
        state: 'cancelled',
        audioPath: '/recordings/one.webm',
      }),
      ...(next ? [next] : []),
    ])

    if (!next) {
      expect(h.recorder.start()).not.toBeNull()

      return
    }
    if (newer === 'recording') h.recorder.toggle()

    saving.resolve('/recordings/two.webm')
    await (finished ?? h.recorder.captureFinished({ ...h.audio, id: next.id }))

    expect(h.dictation.getState().sessions.map((session) => session.state)).toEqual([
      'cancelled',
      'transcribing',
    ])
  },
)

test('a kept cancel whose save fails tells the user and leaves no audio', async () => {
  const h = setup(true)

  h.recorder.cancel()
  h.recorder.toggle()
  h.saveAudio.mockRejectedValueOnce(new Error('ENOSPC: no space left on device, write'))
  await h.recorder.captureFinished(h.audio)
  expect(h.errors).toEqual(['The cancelled dictation could not be saved'])

  expect(h.dictation.getState().sessions).toMatchObject([
    { state: 'cancelled', audioPath: null },
    { state: 'recording' },
  ])
})

test.each([
  {
    reason: 'the pill has nothing worth keeping',
    lose: (h: ReturnType<typeof setup>) => h.recorder.captureDiscarded({ id: h.id }),
    told: false,
  },
  {
    reason: 'the capture fails',
    lose: (h: ReturnType<typeof setup>) =>
      h.recorder.captureFailed({ id: h.id, error: 'Recording too long' }),
    told: true,
  },
  {
    reason: 'the pill closes',
    lose: (h: ReturnType<typeof setup>) => h.recorder.captureClosed(),
    told: true,
  },
  {
    reason: 'the pill never answers',
    lose: () => vi.advanceTimersByTime(recorderTimeouts.stopMs),
    told: true,
  },
])('a kept cancel ends without audio when $reason, and tells the user: $told', async (c) => {
  vi.useFakeTimers()

  const h = setup(true)

  h.recorder.cancel()
  expect(h.dictation.getState().sessions).toMatchObject([{ state: 'keeping' }])
  c.lose(h)
  await h.recorder.captureFinished(h.audio)
  vi.useRealTimers()
  expect(h.errors).toEqual(c.told ? ['The cancelled dictation could not be saved'] : [])
  expect(h.saveAudio).not.toHaveBeenCalled()
  expect(h.dictation.getState().sessions).toMatchObject([{ state: 'cancelled', audioPath: null }])
})

test('a kept cancel whose save never settles ends without audio after the time limit', async () => {
  vi.useFakeTimers()

  const h = setup(true)

  h.recorder.cancel()
  h.saveAudio.mockReturnValueOnce(new Promise(() => {}))

  const result = h.recorder.captureFinished(h.audio)

  await vi.advanceTimersByTimeAsync(recorderTimeouts.saveMs)
  await result
  vi.useRealTimers()
  expect(h.errors).toEqual(['The cancelled dictation could not be saved'])
  expect(h.dictation.getState().sessions).toMatchObject([{ state: 'cancelled', audioPath: null }])
})

test('a capture failure never keeps the audio', async () => {
  const h = setup(true)

  h.recorder.captureFailed({ id: h.id, error: 'Audio capture failed' })
  expect(h.commands.at(-1)).toEqual({ type: 'cancel', id: h.id, keep: false })
  await h.recorder.captureFinished(h.audio)
  expect(h.saveAudio).not.toHaveBeenCalled()
})

test('cancel while stop is pending preserves the confirmed audio', async () => {
  const h = setup()

  h.recorder.toggle()
  h.recorder.cancel()
  expect(h.commands.at(-1)).toEqual({ type: 'stop', id: h.id })
  await h.recorder.captureFinished(h.audio)
  expect(h.dictation.getState().sessions[0]?.state).toBe('transcribing')
})

test('the session keeps the time the user stopped, not the time the audio finished saving', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_000)

  const h = setup()

  vi.setSystemTime(13_400)
  h.recorder.toggle()

  const saving = Promise.withResolvers<string>()

  h.saveAudio.mockReturnValue(saving.promise)

  const finished = h.recorder.captureFinished(h.audio)

  vi.setSystemTime(14_100)
  saving.resolve('/recordings/one.webm')
  await finished
  vi.useRealTimers()

  expect(h.dictation.getState().sessions[0]).toMatchObject({
    state: 'transcribing',
    startedAt: 1_000,
    stoppedAt: 13_400,
  })
})

test('a stop the pill never answers fails after the time limit and allows another recording', () => {
  vi.useFakeTimers()

  const h = setup()
  const states = () => h.dictation.getState().sessions.map((session) => session.state)

  h.recorder.toggle()
  vi.advanceTimersByTime(recorderTimeouts.stopMs - 1)
  expect(states()).toEqual(['recording'])
  vi.advanceTimersByTime(1)
  vi.useRealTimers()

  expect(h.errors).toEqual(['Recording did not finish'])
  expect(h.commands.at(-1)).toEqual({ type: 'cancel', id: h.id, keep: false })
  h.recorder.toggle()
  expect(states()).toEqual(['cancelled', 'recording'])
})

test('a closed pill fails the recording, and nothing starts until the pill has loaded again', () => {
  const h = setup()

  h.recorder.captureClosed()
  expect(h.errors).toEqual(['Capture process closed'])
  expect(h.dictation.getState().sessions[0]?.state).toBe('cancelled')
  expect(h.recorder.start()).toBeNull()
  h.recorder.captureLoaded()
  expect(h.recorder.start()).not.toBeNull()
})

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { keyRef } from '@shared/secrets/schema'
import { sessionId } from '@shared/session'
import { createDictation } from '@main/dictation/dictation'
import { createHistoryActions, availableActions } from './actions'
import { openDatabase } from '@main/storage/database'
import { createHistory, recordHistory, recoverInterrupted } from '@main/storage/history'
import { createSettingsStore } from '@main/storage/settings'

const disposals: (() => void | Promise<void>)[] = []

afterEach(async () => {
  for (const dispose of disposals.splice(0).reverse()) await dispose()
})

const target = { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null }

async function harness(
  options: {
    configured?: boolean
    transcribe?: () => Promise<string>
    clean?: () => Promise<string>
  } = {},
) {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-actions-'))

  disposals.push(() => rm(directory, { recursive: true, force: true }))

  const { db } = openDatabase(directory)

  disposals.push(() => db.close())

  const history = createHistory(db)
  const settings = await createSettingsStore(directory)

  if (options.configured !== false)
    await settings.update({
      models: {
        transcription: null,
        cleanup: {
          provider: 'gateway',
          baseUrl: null,
          keyRef: keyRef.parse(crypto.randomUUID()),
          model: 'cleanup',
        },
      },
    })

  const pipeline = {
    transcribe: vi.fn(options.transcribe ?? (async () => 'new raw')),
    clean: vi.fn(options.clean ?? (async () => 'New final.')),
  }

  const deliver = vi.fn(async () => target)
  const dictation = createDictation({ ...pipeline, deliver })

  disposals.push(recordHistory(dictation, history))

  const deps = { history, pipeline, settings, recordingPath: () => 'kept.wav' }
  const actions = createHistoryActions(deps)
  const id = sessionId.parse(crypto.randomUUID())

  history.record({
    id,
    seq: 1,
    startedAt: 123,
    stoppedAt: 1123,
    state: 'delivered',
    audioPath: 'kept.wav',
    rawText: 'old raw',
    finalText: 'old raw',
    cleanupError: 'offline',
    target,
  })

  return {
    id,
    history,
    actions,
    pipeline,
    deliver,
    dictation,
    deps,
    db,
    interrupt: () => {
      recoverInterrupted(db)
    },
  }
}

function row(h: Awaited<ReturnType<typeof harness>>) {
  const entry = h.history.get(h.id)

  if (!entry) throw new Error('Missing history row')

  return entry
}

test.each(['clean', 'transcribe'] as const)(
  'redo %s updates history and keeps audio without another paste',
  async (action) => {
    const h = await harness()

    expect(availableActions(row(h))).toEqual(['clean', 'transcribe'])
    await h.actions.run(h.id, action)

    expect(h.history.get(h.id)).toMatchObject({
      state: 'delivered',
      rawText: action === 'clean' ? 'old raw' : 'new raw',
      finalText: 'New final.',
      cleanupError: null,
      audioPath: 'kept.wav',
      target,
    })

    expect(h.deliver).not.toHaveBeenCalled()
    expect(h.pipeline.transcribe).toHaveBeenCalledTimes(action === 'clean' ? 0 : 1)
    expect(availableActions(row(h))).toEqual(['transcribe'])
  },
)

test.each(['clean', 'transcribe'] as const)(
  'redo %s preserves the recording when cleanup fails',
  async (action) => {
    const h = await harness({
      clean: async () => {
        throw new Error('cleanup unavailable')
      },
    })

    if (action === 'transcribe') {
      const before = row(h)

      await expect(h.actions.run(h.id, action)).rejects.toThrow('cleanup unavailable')
      expect(row(h)).toEqual(before)

      return
    }

    await h.actions.run(h.id, action)

    const text = 'old raw'

    expect(h.history.get(h.id)).toMatchObject({
      rawText: text,
      finalText: text,
      cleanupError: 'cleanup unavailable',
      audioPath: 'kept.wav',
    })

    expect(h.deliver).not.toHaveBeenCalled()
  },
)

test.each([
  {
    transcribe: async () => {
      throw new Error('transcription unavailable')
    },
    error: 'transcription unavailable',
  },
  { transcribe: async () => ' ', error: 'No speech detected' },
])(
  'a redo that fails to transcribe reports "$error" and leaves the row unchanged',
  async ({ transcribe, error }) => {
    const h = await harness({ transcribe })
    const before = row(h)

    await expect(h.actions.run(h.id, 'transcribe')).rejects.toThrow(error)
    expect(row(h)).toEqual(before)
    expect(before.cleanupError).toBe('offline')
    expect(h.pipeline.clean).not.toHaveBeenCalled()
    expect(h.actions.isBusy(h.id)).toBe(false)
  },
)

test('empty redo cleanup output is a cleanup failure that keeps the audio', async () => {
  const h = await harness({ clean: async () => ' ' })

  await h.actions.run(h.id, 'clean')

  expect(h.history.get(h.id)).toMatchObject({
    cleanupError: 'Cleanup returned no text',
    audioPath: 'kept.wav',
  })
})

function failedRow(
  h: Awaited<ReturnType<typeof harness>>,
  step: 'transcribing' | 'delivering' = 'transcribing',
  cleanupError: string | null = null,
) {
  const base = {
    id: h.id,
    seq: 1,
    startedAt: 123,
    stoppedAt: 1123,
    audioPath: 'kept.wav',
    error: 'offline',
  }

  h.history.record(
    step === 'transcribing'
      ? { ...base, state: 'failed', step }
      : { ...base, state: 'failed', step, rawText: 'paid raw', finalText: 'Paid.', cleanupError },
  )
}

function cancelledRow(h: Awaited<ReturnType<typeof harness>>) {
  h.history.record({ id: h.id, seq: 1, startedAt: 123, state: 'cancelled', audioPath: 'kept.wav' })
}

const retryable = [
  { state: 'failed', record: failedRow },
  { state: 'cancelled', record: cancelledRow },
] as const

test.each(retryable)(
  'retry makes the text of a $state row, pastes nothing, starts no session and keeps its audio',
  async ({ record }) => {
    const h = await harness()

    record(h)
    expect(availableActions(row(h))).toEqual(['retry'])
    await h.actions.run(h.id, 'retry')

    expect(row(h)).toMatchObject({
      state: 'recovered',
      startedAt: 123,
      rawText: 'new raw',
      finalText: 'New final.',
      error: null,
      cleanupError: null,
      target: null,
      audioPath: 'kept.wav',
    })

    expect(availableActions(row(h))).toEqual(['transcribe'])

    expect(h.pipeline.transcribe).toHaveBeenCalledExactlyOnceWith({
      sessionId: h.id,
      audioPath: 'kept.wav',
    })

    expect(h.deliver).not.toHaveBeenCalled()
    expect(h.dictation.getState().sessions).toEqual([])
  },
)

test('retry works without a cleanup model', async () => {
  const h = await harness({ configured: false })

  failedRow(h)
  await h.actions.run(h.id, 'retry')
  expect(row(h)).toMatchObject({ state: 'recovered', rawText: 'new raw' })
})

const retryFailures = [
  {
    transcribe: async () => {
      throw new Error('still offline')
    },
    error: 'still offline',
  },
  { transcribe: async () => ' ', error: 'No speech detected' },
]

test.each(retryable.flatMap((row) => retryFailures.map((failure) => ({ ...row, ...failure }))))(
  'a retry of a $state row that fails with "$error" stays retryable, shows that reason and keeps the audio',
  async ({ state, record, transcribe, error }) => {
    const h = await harness({ transcribe })

    record(h)
    await expect(h.actions.run(h.id, 'retry')).rejects.toThrow(error)

    expect(row(h)).toMatchObject({
      state,
      error,
      rawText: null,
      audioPath: 'kept.wav',
    })

    expect(availableActions(row(h))).toEqual(['retry'])
    expect(h.actions.isBusy(h.id)).toBe(false)
  },
)

test.each(retryable)(
  'a retry of a $state row whose cleanup fails keeps the raw text and the audio, and can be cleaned again',
  async ({ record }) => {
    const h = await harness({
      clean: async () => {
        throw new Error('cleanup unavailable')
      },
    })

    record(h)
    await h.actions.run(h.id, 'retry')

    expect(row(h)).toMatchObject({
      state: 'recovered',
      finalText: 'new raw',
      cleanupError: 'cleanup unavailable',
      audioPath: 'kept.wav',
    })

    expect(availableActions(row(h))).toEqual(['clean', 'transcribe'])
    h.pipeline.clean.mockResolvedValue('Clean.')
    await h.actions.run(h.id, 'clean')

    expect(row(h)).toMatchObject({
      state: 'recovered',
      finalText: 'Clean.',
      cleanupError: null,
      audioPath: 'kept.wav',
    })

    expect(h.deliver).not.toHaveBeenCalled()
  },
)

test.each(retryable)(
  'quitting during the cleanup of a retry of a $state row keeps the transcript, and the next retry does not buy it again',
  async ({ state, record }) => {
    const pending = Promise.withResolvers<string>()
    const h = await harness({ clean: () => pending.promise })

    record(h)

    const run = h.actions.run(h.id, 'retry')

    await vi.waitFor(() => expect(row(h)).toMatchObject({ state, rawText: 'new raw' }))

    const restarted = createHistoryActions({
      ...h.deps,
      pipeline: { ...h.pipeline, clean: async () => 'Final.' },
    })

    await restarted.run(h.id, 'retry')
    expect(h.pipeline.transcribe).toHaveBeenCalledOnce()
    expect(row(h)).toMatchObject({ state: 'recovered', rawText: 'new raw', finalText: 'Final.' })
    pending.resolve('Final.')
    await run
  },
)

test('a row interrupted during cleanup is retried from the transcript it already paid for', async () => {
  const h = await harness()

  h.history.record({
    id: h.id,
    seq: 1,
    startedAt: 123,
    stoppedAt: 1123,
    audioPath: 'kept.wav',
    state: 'cleaning',
    rawText: 'paid raw',
  })

  h.interrupt()
  await h.actions.run(h.id, 'retry')
  expect(h.pipeline.transcribe).not.toHaveBeenCalled()
  expect(h.pipeline.clean).toHaveBeenCalledExactlyOnceWith({ sessionId: h.id, rawText: 'paid raw' })
  expect(row(h)).toMatchObject({ state: 'recovered', finalText: 'New final.' })
})

test('a failed paste keeps its text to copy, and only a cleanup failure offers more work', async () => {
  const h = await harness()

  failedRow(h, 'delivering')
  expect(row(h).finalText).toBe('Paid.')
  expect(availableActions(row(h))).toEqual([])
  failedRow(h, 'delivering', 'cleanup offline')
  expect(availableActions(row(h))).toEqual(['clean', 'transcribe'])
  await h.actions.run(h.id, 'clean')

  expect(row(h)).toMatchObject({
    state: 'recovered',
    rawText: 'paid raw',
    finalText: 'New final.',
    cleanupError: null,
  })

  expect(h.deliver).not.toHaveBeenCalled()
})

test('a path stored in the database never decides which file is uploaded', async () => {
  const h = await harness()

  h.history.saveText(h.id, {
    rawText: 'old raw',
    finalText: 'old raw',
    cleanupError: 'offline',
  })

  h.db
    .prepare('UPDATE history SET audio_path = ? WHERE id = ?')
    .run('/Users/someone/private.key', h.id)

  await h.actions.run(h.id, 'transcribe')

  expect(h.pipeline.transcribe).toHaveBeenCalledExactlyOnceWith({
    sessionId: h.id,
    audioPath: 'kept.wav',
  })
})

test('redo with no cleanup model refuses without changing history or starting providers', async () => {
  const h = await harness({ configured: false })
  const before = h.history.get(h.id)

  await expect(h.actions.run(h.id, 'clean')).rejects.toThrow('Cleanup model is not configured')
  expect(h.history.get(h.id)).toEqual(before)
  expect(h.pipeline.clean).not.toHaveBeenCalled()
  expect(h.actions.isBusy(h.id)).toBe(false)
})

test('double clicking redo runs once and busy subscribers see its start and finish', async () => {
  const pending = Promise.withResolvers<string>()
  const h = await harness({ clean: () => pending.promise })
  const changes: boolean[] = []

  h.actions.subscribe(() => {
    changes.push(h.actions.isBusy(h.id))
  })

  const run = h.actions.run(h.id, 'clean')

  expect(h.actions.isBusy(h.id)).toBe(true)
  await expect(h.actions.run(h.id, 'transcribe')).rejects.toThrow('already being processed')
  pending.resolve('Clean.')
  await run
  expect(h.pipeline.clean).toHaveBeenCalledOnce()
  expect(changes).toEqual([true, false])
})

test('actions refuse missing rows, unavailable actions and delivered success', async () => {
  const h = await harness()

  await expect(h.actions.run(sessionId.parse(crypto.randomUUID()), 'clean')).rejects.toThrow(
    'not available',
  )

  await expect(h.actions.run(h.id, 'retry')).rejects.toThrow('not available')
  await h.actions.run(h.id, 'clean')
  await expect(h.actions.run(h.id, 'clean')).rejects.toThrow('not available')

  h.history.record({
    id: h.id,
    seq: 1,
    startedAt: 123,
    stoppedAt: 1123,
    state: 'delivering',
    audioPath: 'kept.wav',
    rawText: 'raw',
    finalText: 'raw',
    cleanupError: 'offline',
  })

  expect(availableActions(row(h))).toEqual([])
})

test('an empty cleanup failure message still keeps audio and offers redo', async () => {
  const h = await harness({
    clean: async () => {
      throw new Error('')
    },
  })

  await h.actions.run(h.id, 'clean')
  expect(h.history.get(h.id)).toMatchObject({ cleanupError: '', audioPath: 'kept.wav' })
  expect(availableActions(row(h))).toEqual(['clean', 'transcribe'])
})

test('a successful delivery can be re-transcribed with no cleanup model and keeps its recording', async () => {
  const h = await harness({ configured: false })

  h.history.saveText(h.id, { rawText: 'previous', finalText: 'Previous.', cleanupError: null })
  expect(availableActions(row(h))).toEqual(['transcribe'])
  await h.actions.run(h.id, 'transcribe')

  expect(row(h)).toMatchObject({
    state: 'delivered',
    rawText: 'new raw',
    finalText: 'new raw',
    cleanupError: null,
    audioPath: 'kept.wav',
  })

  expect(h.pipeline.clean).not.toHaveBeenCalled()
  expect(h.deliver).not.toHaveBeenCalled()
})

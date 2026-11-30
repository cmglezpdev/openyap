import type { DeliveryTarget } from '../../shared/delivery'
import { expect, test, vi } from 'vitest'
import { sessionId } from '../../shared/session'
import type { Session, SessionId } from '../../shared/session'
import { createDictation } from './dictation'
import type { CommandResult, Dictation } from './dictation'
import type { DictationState } from './reducer'

function started(result: CommandResult): SessionId {
  if (!result.ok) throw new Error(result.reason)
  return result.id
}

function record(dictation: Dictation, audioPath: string): SessionId {
  const id = started(dictation.start())
  expect(dictation.stop(audioPath)).toEqual({ ok: true, id })
  return id
}

function session(dictation: Dictation, id: SessionId): Session {
  const found = dictation.getState().sessions.find(item => item.id === id)
  if (!found) throw new Error(`Missing session ${id}`)
  return found
}

function until(dictation: Dictation, predicate: (state: DictationState) => boolean): Promise<void> {
  if (predicate(dictation.getState())) return Promise.resolve()
  return new Promise(resolve => {
    const unsubscribe = dictation.subscribe(state => {
      if (predicate(state)) {
        unsubscribe()
        resolve()
      }
    })
  })
}

function reaches(dictation: Dictation, id: SessionId, state: Session['state']): Promise<void> {
  return until(dictation, snapshot => snapshot.sessions.some(item => item.id === id && item.state === state))
}

function pending<T>(map: Map<SessionId, T>, id: SessionId): T {
  const found = map.get(id)
  if (!found) throw new Error(`Missing pending operation ${id}`)
  return found
}

function setup() {
  const transcriptions = new Map<SessionId, PromiseWithResolvers<string>>()
  const cleanups = new Map<SessionId, PromiseWithResolvers<string>>()
  const deliveries = new Map<SessionId, PromiseWithResolvers<DeliveryTarget>>()
  const transcribe = vi.fn(({ sessionId }: { sessionId: SessionId; audioPath: string }) => {
    const operation = Promise.withResolvers<string>()
    transcriptions.set(sessionId, operation)
    return operation.promise
  })
  const clean = vi.fn(({ sessionId }: { sessionId: SessionId; rawText: string }) => {
    const operation = Promise.withResolvers<string>()
    cleanups.set(sessionId, operation)
    return operation.promise
  })
  const deliver = vi.fn(({ sessionId }: { sessionId: SessionId; finalText: string }) => {
    const operation = Promise.withResolvers<DeliveryTarget>()
    deliveries.set(sessionId, operation)
    return operation.promise
  })
  const dictation = createDictation({ transcribe, clean, deliver })
  return {
    dictation, transcribe, clean, deliver, transcriptions, cleanups, deliveries,
    async finish(id: SessionId, text: string) {
      pending(transcriptions, id).resolve(`raw ${text}`)
      await reaches(dictation, id, 'cleaning')
      pending(cleanups, id).resolve(text)
      await until(dictation, state => state.sessions.some(item =>
        item.id === id && (item.state === 'ready' || item.state === 'delivering'),
      ))
    },
    async delivered(id: SessionId) {
      pending(deliveries, id).resolve({ bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null })
      await reaches(dictation, id, 'delivered')
    },
  }
}

test('three sessions whose pipelines finish in the order 3, 1, 2 are delivered in the order 1, 2, 3', async () => {
  const h = setup()
  const first = record(h.dictation, 'one.wav')
  const second = record(h.dictation, 'two.wav')
  const third = record(h.dictation, 'three.wav')
  expect(h.transcribe.mock.calls).toEqual([
    [{ sessionId: first, audioPath: 'one.wav' }],
    [{ sessionId: second, audioPath: 'two.wav' }],
    [{ sessionId: third, audioPath: 'three.wav' }],
  ])
  await h.finish(third, 'Three.')
  expect(h.deliver).not.toHaveBeenCalled()
  expect(session(h.dictation, third).state).toBe('ready')
  await h.finish(first, 'One.')
  expect(h.deliver.mock.calls).toEqual([[{ sessionId: first, finalText: 'One.' }]])
  await h.delivered(first)
  expect(h.deliver).toHaveBeenCalledTimes(1)
  await h.finish(second, 'Two.')
  await h.delivered(second)
  expect(h.deliver.mock.calls).toEqual([
    [{ sessionId: first, finalText: 'One.' }],
    [{ sessionId: second, finalText: 'Two.' }],
    [{ sessionId: third, finalText: 'Three.' }],
  ])
  await h.delivered(third)
  expect(h.dictation.getState().sessions.map(item => item.state)).toEqual([
    'delivered', 'delivered', 'delivered',
  ])
})

test('a failed session 1 does not block the delivery of session 2', async () => {
  const h = setup()
  const first = record(h.dictation, 'one.wav')
  const second = record(h.dictation, 'two.wav')
  await h.finish(second, 'Two.')
  expect(h.deliver).not.toHaveBeenCalled()
  pending(h.transcriptions, first).reject(new Error('transcription offline'))
  await reaches(h.dictation, first, 'failed')
  expect(session(h.dictation, first)).toEqual({
    id: first, seq: 1, startedAt: expect.any(Number), state: 'failed', step: 'transcribing',
    audioPath: 'one.wav', error: 'transcription offline',
  })
  expect(h.clean.mock.calls).toEqual([[{ sessionId: second, rawText: 'raw Two.' }]])
  expect(h.deliver.mock.calls).toEqual([[{ sessionId: second, finalText: 'Two.' }]])
  await h.delivered(second)
})

test('a cancelled recording never reaches the transcriber', async () => {
  const h = setup()
  const cancelled = started(h.dictation.start())
  expect(h.dictation.cancel()).toEqual({ ok: true, id: cancelled })
  expect(h.transcribe).not.toHaveBeenCalled()
  expect(session(h.dictation, cancelled)).toEqual({ id: cancelled, seq: 1, startedAt: expect.any(Number), state: 'cancelled' })
  const stopped = record(h.dictation, 'stopped.wav')
  expect(h.transcribe.mock.calls).toEqual([[{ sessionId: stopped, audioPath: 'stopped.wav' }]])
  await h.finish(stopped, 'Stopped.')
  await h.delivered(stopped)
})

test('a second start while a session records is rejected', () => {
  const h = setup()
  const first = started(h.dictation.start())
  const before = h.dictation.getState()
  expect(h.dictation.start()).toEqual({ ok: false, reason: 'already-recording' })
  expect(h.dictation.getState()).toBe(before)
  expect(h.dictation.getState().sessions).toHaveLength(1)
  expect(h.dictation.stop('one.wav')).toEqual({ ok: true, id: first })
  const second = started(h.dictation.start())
  expect(second).not.toBe(first)
  expect(h.dictation.getState().sessions.map(item => item.state)).toEqual(['transcribing', 'recording'])
})

test('a failed cleanup delivers the raw transcript and records the cleanup error', async () => {
  const h = setup()
  const id = record(h.dictation, 'one.wav')
  pending(h.transcriptions, id).resolve('paid raw text')
  await reaches(h.dictation, id, 'cleaning')
  pending(h.cleanups, id).reject(new Error('cleanup offline'))
  await reaches(h.dictation, id, 'delivering')
  expect(session(h.dictation, id)).toMatchObject({ state: 'delivering', audioPath: 'one.wav', finalText: 'paid raw text', cleanupError: 'cleanup offline' })
  expect(h.deliver.mock.calls).toEqual([[{ sessionId: id, finalText: 'paid raw text' }]])
  await h.delivered(id)
  expect(session(h.dictation, id)).toMatchObject({ state: 'delivered', target: { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null }, finalText: 'paid raw text', cleanupError: 'cleanup offline' })
})

test('a deliverer rejection keeps both texts and releases the next session', async () => {
  const h = setup()
  const first = record(h.dictation, 'one.wav')
  const second = record(h.dictation, 'two.wav')
  await h.finish(first, 'One.')
  await h.finish(second, 'Two.')
  expect(h.deliver).toHaveBeenCalledTimes(1)
  pending(h.deliveries, first).reject(new Error('paste unavailable'))
  await reaches(h.dictation, first, 'failed')
  expect(session(h.dictation, first)).toEqual({
    id: first, seq: 1, startedAt: expect.any(Number), state: 'failed', step: 'delivering', audioPath: 'one.wav',
    rawText: 'raw One.', finalText: 'One.', cleanupError: null, error: 'paste unavailable',
  })
  expect(h.deliver.mock.calls).toEqual([
    [{ sessionId: first, finalText: 'One.' }],
    [{ sessionId: second, finalText: 'Two.' }],
  ])
  await h.delivered(second)
})

test('a delivery in flight holds back a ready later session until it settles', async () => {
  const h = setup()
  const first = record(h.dictation, 'one.wav')
  const second = record(h.dictation, 'two.wav')
  await h.finish(first, 'One.')
  await h.finish(second, 'Two.')
  expect(session(h.dictation, first).state).toBe('delivering')
  expect(session(h.dictation, second).state).toBe('ready')
  expect(h.deliver.mock.calls).toEqual([[{ sessionId: first, finalText: 'One.' }]])
  await h.delivered(first)
  expect(h.deliver.mock.calls).toEqual([
    [{ sessionId: first, finalText: 'One.' }],
    [{ sessionId: second, finalText: 'Two.' }],
  ])
  await h.delivered(second)
})

test.each(['delivered', 'failed'] as const)('close waits for an in-flight delivery to become %s and prevents later deliveries', async outcome => {
  const h = setup()
  const first = record(h.dictation, 'one.wav')
  const second = record(h.dictation, 'two.wav')
  const third = record(h.dictation, 'three.wav')
  await h.finish(first, 'One.')
  await h.finish(second, 'Two.')
  const closed = vi.fn()
  const closing = h.dictation.close().then(closed)
  await h.finish(third, 'Three.')
  expect(closed).not.toHaveBeenCalled()
  expect(session(h.dictation, first).state).toBe('delivering')
  if (outcome === 'delivered') await h.delivered(first)
  else {
    pending(h.deliveries, first).reject(new Error('paste unavailable'))
    await reaches(h.dictation, first, 'failed')
  }
  await closing
  expect(closed).toHaveBeenCalledTimes(1)
  expect(h.deliver.mock.calls).toEqual([[{ sessionId: first, finalText: 'One.' }]])
  expect(session(h.dictation, second)).toMatchObject({ state: 'ready', audioPath: 'two.wav' })
  expect(session(h.dictation, third)).toMatchObject({ state: 'ready', audioPath: 'three.wav' })
  await h.dictation.close()
})

test('close resolves without waiting for transcription and still prevents its later delivery', async () => {
  const h = setup()
  const id = record(h.dictation, 'one.wav')
  await h.dictation.close()
  expect(session(h.dictation, id).state).toBe('transcribing')
  await h.finish(id, 'One.')
  expect(session(h.dictation, id)).toMatchObject({ state: 'ready', audioPath: 'one.wav' })
  expect(h.deliver).not.toHaveBeenCalled()
})

test('a cancelled session 1 does not block session 2', async () => {
  const h = setup()
  const first = started(h.dictation.start())
  expect(h.dictation.cancel()).toEqual({ ok: true, id: first })
  const second = record(h.dictation, 'two.wav')
  await h.finish(second, 'Two.')
  expect(h.deliver.mock.calls).toEqual([[{ sessionId: second, finalText: 'Two.' }]])
  await h.delivered(second)
})

test('stop and cancel with no recording give not-recording', () => {
  const h = setup()
  expect(h.dictation.stop('absent.wav')).toEqual({ ok: false, reason: 'not-recording' })
  expect(h.dictation.cancel()).toEqual({ ok: false, reason: 'not-recording' })
  expect(h.dictation.getState()).toEqual({ sessions: [], nextSeq: 1 })
  const id = started(h.dictation.start())
  expect(h.dictation.stop('one.wav')).toEqual({ ok: true, id })
  expect(h.dictation.stop('again.wav')).toEqual({ ok: false, reason: 'not-recording' })
  expect(h.dictation.cancel()).toEqual({ ok: false, reason: 'not-recording' })
  expect(h.transcribe.mock.calls).toEqual([[{ sessionId: id, audioPath: 'one.wav' }]])
  const cancelled = started(h.dictation.start())
  expect(h.dictation.cancel()).toEqual({ ok: true, id: cancelled })
})

test('subscribers see every accepted state and unsubscribe stops notifications', async () => {
  const h = setup()
  const snapshots: DictationState[] = []
  const unsubscribe = h.dictation.subscribe(state => { snapshots.push(state) })
  const id = record(h.dictation, 'one.wav')
  await h.finish(id, 'One.')
  await h.delivered(id)
  expect(snapshots.map(state => state.sessions.map(item => item.state))).toEqual([
    ['recording'], ['transcribing'], ['cleaning'], ['ready'], ['delivering'], ['delivered'],
  ])
  expect(h.dictation.cancel()).toEqual({ ok: false, reason: 'not-recording' })
  expect(snapshots).toHaveLength(6)
  unsubscribe()
  unsubscribe()
  h.dictation.start()
  h.dictation.cancel()
  expect(snapshots).toHaveLength(6)
})

test('throwing listeners do not break the pipeline or other subscribers', async () => {
  const h = setup()
  h.dictation.subscribe(() => { throw new Error('listener failed') })
  const observer = vi.fn()
  h.dictation.subscribe(observer)
  const id = record(h.dictation, 'one.wav')
  await h.finish(id, 'One.')
  expect(h.deliver.mock.calls).toEqual([[{ sessionId: id, finalText: 'One.' }]])
  await h.delivered(id)
  expect(observer).toHaveBeenCalledTimes(6)
})

test.each(['transcribing', 'delivering'] satisfies Session['state'][])(
  'a synchronous throw during %s becomes a failure', async step => {
    const h = setup()
    const error = new Error(`${step} threw`)
    if (step === 'transcribing') h.transcribe.mockImplementationOnce(() => { throw error })
    if (step === 'delivering') h.deliver.mockImplementationOnce(() => { throw error })
    const id = record(h.dictation, 'one.wav')
    if (step !== 'transcribing') {
      pending(h.transcriptions, id).resolve('raw')
      if (step === 'delivering') {
        await reaches(h.dictation, id, 'cleaning')
        pending(h.cleanups, id).resolve('Final.')
      }
    }
    await reaches(h.dictation, id, 'failed')
    const texts = step === 'transcribing' ? {}
      : { rawText: 'raw', finalText: 'Final.', cleanupError: null }
    expect(session(h.dictation, id)).toEqual({
      id, seq: 1, startedAt: expect.any(Number), state: 'failed', step, audioPath: 'one.wav', error: error.message, ...texts,
    })
  },
)

test('a rejection without an Error still records a message', async () => {
  const h = setup()
  const id = record(h.dictation, 'one.wav')
  pending(h.transcriptions, id).reject('offline')
  await reaches(h.dictation, id, 'failed')
  expect(session(h.dictation, id)).toMatchObject({ state: 'failed', error: 'offline' })
})

test('an empty transcript fails the session with No speech detected and calls no cleanup', async () => {
  const clean = vi.fn(async () => 'unused')
  const deliver = vi.fn(async () => ({ bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null }))
  const dictation = createDictation({ transcribe: async () => ' \n\t ', clean, deliver })
  const id = record(dictation, 'silent.webm')
  await reaches(dictation, id, 'failed')
  expect(session(dictation, id)).toMatchObject({ state: 'failed', error: 'No speech detected', step: 'transcribing', audioPath: 'silent.webm' })
  expect(clean).not.toHaveBeenCalled()
  expect(deliver).not.toHaveBeenCalled()
})

test('an empty cleanup result delivers the raw transcript and reports a cleanup error', async () => {
  const delivered: string[] = []
  const dictation = createDictation({ transcribe: async () => 'raw words', clean: async () => '  \n', deliver: async ({ finalText }) => { delivered.push(finalText); return { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null } } })
  const id = record(dictation, 'kept.webm')
  await reaches(dictation, id, 'delivered')
  expect(session(dictation, id)).toMatchObject({ state: 'delivered', finalText: 'raw words', cleanupError: 'Cleanup returned no text' })
  expect(delivered).toEqual(['raw words'])
})

test('retry joins the end of the queue while another paste is in flight and refuses duplicate clicks', async () => {
  const h = setup()
  const first = record(h.dictation, 'one.wav')
  const second = record(h.dictation, 'two.wav')
  pending(h.transcriptions, first).reject(new Error('offline'))
  await reaches(h.dictation, first, 'failed')
  const failed = session(h.dictation, first)
  await h.finish(second, 'Two.')
  const retry = { id: first, startedAt: failed.startedAt, audioPath: 'one.wav', from: 'audio' } as const
  expect(h.dictation.retry(retry)).toEqual({ ok: true, id: first })
  expect(h.dictation.retry(retry)).toEqual({ ok: false, reason: 'not-retryable' })
  await h.finish(first, 'One retried.')
  expect(h.deliver.mock.calls).toEqual([[{ sessionId: second, finalText: 'Two.' }]])
  await h.delivered(second)
  expect(h.deliver.mock.calls.at(-1)).toEqual([{ sessionId: first, finalText: 'One retried.' }])
  await h.delivered(first)
  expect(session(h.dictation, first)).toMatchObject({ seq: 3, startedAt: failed.startedAt, audioPath: 'one.wav', rawText: 'raw One retried.' })
})

test('retry after restart delivers saved text without another provider call, yields focus first, and refuses after close', async () => {
  const effects: string[] = []
  const transcribe = vi.fn(async () => 'raw')
  const clean = vi.fn(async () => 'final')
  const dictation = createDictation({ transcribe, clean, yieldFocus: async () => { effects.push('focus') }, deliver: async ({ finalText }) => { effects.push(finalText); return { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null } } })
  const source = { id: sessionId.parse(crypto.randomUUID()), startedAt: 123, audioPath: 'kept.wav', from: 'text', rawText: 'raw paid', finalText: 'Paid.', cleanupError: 'cleanup offline' } as const
  expect(dictation.retry(source)).toEqual({ ok: true, id: source.id })
  await reaches(dictation, source.id, 'delivered')
  expect(effects).toEqual(['focus', 'Paid.'])
  expect(transcribe).not.toHaveBeenCalled()
  expect(clean).not.toHaveBeenCalled()
  expect(session(dictation, source.id)).toMatchObject({ startedAt: 123, rawText: 'raw paid', cleanupError: 'cleanup offline' })
  record(dictation, 'ordinary.wav')
  await vi.waitFor(() => expect(effects).toEqual(['focus', 'Paid.', 'final']))
  await dictation.close()
  expect(dictation.retry({ ...source, id: sessionId.parse(crypto.randomUUID()) })).toEqual({ ok: false, reason: 'not-retryable' })
  expect(dictation.retry(source)).toEqual({ ok: false, reason: 'not-retryable' })
})

test('a retry from the transcript cleans it without transcribing again, and a cleanup failure pastes the transcript', async () => {
  const transcribe = vi.fn(async () => 'unused')
  const deliver = vi.fn(async () => ({ bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null }))
  const dictation = createDictation({ transcribe, clean: async () => { throw new Error('offline') }, deliver })
  const id = sessionId.parse(crypto.randomUUID())
  expect(dictation.retry({ id, startedAt: 1, audioPath: 'kept.wav', from: 'transcript', rawText: 'paid raw' })).toEqual({ ok: true, id })
  expect(dictation.getState().sessions).toMatchObject([{ id, state: 'cleaning', startedAt: 1, audioPath: 'kept.wav', rawText: 'paid raw' }])
  await vi.waitFor(() => expect(dictation.getState().sessions).toMatchObject([{ state: 'delivered', cleanupError: 'offline' }]))
  expect(deliver).toHaveBeenCalledExactlyOnceWith({ sessionId: id, finalText: 'paid raw' })
  expect(transcribe).not.toHaveBeenCalled()
})

test('quitting during retry focus hand-back prevents its paste and settles close', async () => {
  const focus = Promise.withResolvers<void>()
  const deliver = vi.fn(async () => ({ bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null }))
  const dictation = createDictation({ transcribe: async () => 'raw', clean: async () => 'final', deliver, yieldFocus: () => focus.promise })
  const id = sessionId.parse(crypto.randomUUID())
  dictation.retry({ id, startedAt: 1, audioPath: 'kept.wav', from: 'text', rawText: 'raw', finalText: 'Final.', cleanupError: null })
  const closing = dictation.close()
  focus.resolve()
  await closing
  expect(deliver).not.toHaveBeenCalled()
  expect(session(dictation, id)).toMatchObject({ state: 'failed', step: 'delivering', error: 'OpenYap is closing' })
})

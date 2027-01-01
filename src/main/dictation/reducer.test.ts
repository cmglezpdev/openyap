import { expect, test } from 'vitest'
import type { Session, SessionId } from '@shared/session'
import { initialState, nextDeliverable, transition } from './reducer'
import type { DictationState, SessionEvent } from './reducer'

const firstId = 'first' as SessionId
const secondId = 'second' as SessionId
const missingId = 'missing' as SessionId

function apply(state: DictationState, event: SessionEvent): DictationState {
  const result = transition(state, event)

  if (!result.ok) throw new Error(result.reason)

  return result.state
}

const variants: Session[] = [
  { id: firstId, seq: 1, state: 'recording', startedAt: 10 },
  {
    id: firstId,
    seq: 1,
    startedAt: 10,
    stoppedAt: 1010,
    state: 'transcribing',
    audioPath: 'one.wav',
  },
  {
    id: firstId,
    seq: 1,
    startedAt: 10,
    stoppedAt: 1010,
    state: 'cleaning',
    audioPath: 'one.wav',
    rawText: 'raw',
  },
  {
    id: firstId,
    seq: 1,
    startedAt: 10,
    stoppedAt: 1010,
    state: 'ready',
    audioPath: 'one.wav',
    rawText: 'raw',
    finalText: 'final',
    cleanupError: null,
  },
  {
    id: firstId,
    seq: 1,
    startedAt: 10,
    stoppedAt: 1010,
    state: 'delivering',
    audioPath: 'one.wav',
    rawText: 'raw',
    finalText: 'final',
    cleanupError: null,
  },
  {
    id: firstId,
    seq: 1,
    startedAt: 10,
    stoppedAt: 1010,
    state: 'delivered',
    audioPath: 'one.wav',
    rawText: 'raw',
    target: { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null },
    finalText: 'final',
    cleanupError: null,
  },
  { id: firstId, seq: 1, startedAt: 10, state: 'keeping' },
  { id: firstId, seq: 1, startedAt: 10, state: 'cancelled', audioPath: null },
  {
    id: firstId,
    seq: 1,
    startedAt: 10,
    stoppedAt: 1010,
    state: 'failed',
    audioPath: 'one.wav',
    error: 'offline',
    step: 'transcribing',
  },
  {
    id: firstId,
    seq: 1,
    startedAt: 10,
    stoppedAt: 1010,
    state: 'failed',
    audioPath: 'one.wav',
    error: 'offline',
    step: 'delivering',
    rawText: 'raw',
    finalText: 'final',
    cleanupError: null,
  },
]

const events: SessionEvent[] = [
  { type: 'stopped', audioPath: 'one.wav', stoppedAt: 1010 },
  { type: 'cancelled', keep: false },
  { type: 'audioKept', id: firstId, audioPath: 'one.wav' },
  { type: 'transcribed', id: firstId, rawText: 'raw' },
  { type: 'cleaned', id: firstId, finalText: 'final', cleanupError: null },
  { type: 'deliveryStarted', id: firstId },
  {
    type: 'delivered',
    id: firstId,
    target: { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null },
  },
  { type: 'failed', id: firstId, error: 'offline' },
]

const accepted: Record<Session['state'], readonly SessionEvent['type'][]> = {
  recording: ['stopped', 'cancelled'],
  transcribing: ['transcribed', 'failed'],
  cleaning: ['cleaned'],
  ready: ['deliveryStarted'],
  delivering: ['delivered', 'failed'],
  delivered: [],
  keeping: ['audioKept'],
  cancelled: [],
  failed: [],
}

test('only valid events are accepted in every session state', () => {
  for (const session of variants) {
    const state = { sessions: [session], nextSeq: 2 }

    for (const event of events) {
      const result = transition(state, event)

      if (accepted[session.state].includes(event.type)) {
        expect(result.ok, `${session.state}: ${event.type}`).toBe(true)
      } else {
        const reason =
          event.type === 'stopped' || event.type === 'cancelled'
            ? 'not-recording'
            : 'invalid-transition'

        expect(result, `${session.state}: ${event.type}`).toEqual({ ok: false, reason })
      }
    }
  }
})

test('unknown session ids are rejected for every targeted event', () => {
  for (const event of events) {
    if ('id' in event) {
      expect(transition(initialState, { ...event, id: missingId })).toEqual({
        ok: false,
        reason: 'invalid-transition',
      })
    }
  }
})

test('recordings receive increasing sequence numbers and cannot overlap or reuse ids', () => {
  let state = apply(initialState, { type: 'started', id: firstId, startedAt: 10 })

  expect(transition(state, { type: 'started', id: secondId, startedAt: 20 })).toEqual({
    ok: false,
    reason: 'already-recording',
  })

  state = apply(state, { type: 'cancelled', keep: false })

  expect(transition(state, { type: 'started', id: firstId, startedAt: 20 })).toEqual({
    ok: false,
    reason: 'invalid-transition',
  })

  state = apply(state, { type: 'started', id: secondId, startedAt: 20 })

  expect(state).toEqual({
    sessions: [
      { id: firstId, seq: 1, startedAt: 10, state: 'cancelled', audioPath: null },
      { id: secondId, seq: 2, state: 'recording', startedAt: 20 },
    ],
    nextSeq: 3,
  })
})

test.each(['one.wav', null])('a kept cancel ends as cancelled with its audio: %s', (audioPath) => {
  const recording: DictationState = {
    sessions: [{ id: firstId, seq: 1, startedAt: 10, state: 'recording' }],
    nextSeq: 2,
  }

  const keeping = apply(recording, { type: 'cancelled', keep: true })

  expect(keeping.sessions).toEqual([{ id: firstId, seq: 1, startedAt: 10, state: 'keeping' }])

  expect(apply(keeping, { type: 'audioKept', id: firstId, audioPath }).sessions).toEqual([
    { id: firstId, seq: 1, startedAt: 10, state: 'cancelled', audioPath },
  ])
})

test('the full lifecycle preserves paid text until delivery and retains audio and both texts for history', () => {
  let state = initialState

  const lifecycle: SessionEvent[] = [
    { type: 'started', id: firstId, startedAt: 10 },
    { type: 'stopped', audioPath: 'one.wav', stoppedAt: 1010 },
    { type: 'transcribed', id: firstId, rawText: 'raw' },
    { type: 'cleaned', id: firstId, finalText: 'final', cleanupError: null },
  ]

  for (const event of lifecycle) state = apply(state, event)

  expect(nextDeliverable(state)).toEqual({
    id: firstId,
    seq: 1,
    startedAt: 10,
    stoppedAt: 1010,
    state: 'ready',
    audioPath: 'one.wav',
    rawText: 'raw',
    finalText: 'final',
    cleanupError: null,
  })

  state = apply(state, { type: 'deliveryStarted', id: firstId })
  expect(nextDeliverable(state)).toBeNull()

  state = apply(state, {
    type: 'delivered',
    id: firstId,
    target: { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null },
  })

  expect(state.sessions).toEqual([
    {
      id: firstId,
      seq: 1,
      startedAt: 10,
      stoppedAt: 1010,
      state: 'delivered',
      audioPath: 'one.wav',
      rawText: 'raw',
      target: { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null },
      finalText: 'final',
      cleanupError: null,
    },
  ])
})

test('only the earliest unfinished session can start delivery', () => {
  const later: Session = {
    id: secondId,
    seq: 2,
    startedAt: 10,
    stoppedAt: 1010,
    state: 'ready',
    audioPath: 'two.wav',
    rawText: 'two',
    finalText: 'Two.',
    cleanupError: null,
  }

  for (const earlier of variants) {
    const state = { sessions: [earlier, later], nextSeq: 3 }
    const over = ['delivered', 'keeping', 'cancelled', 'failed'].includes(earlier.state)

    expect(nextDeliverable(state)).toEqual(
      over ? later : earlier.state === 'ready' ? earlier : null,
    )

    const delivery = transition(state, { type: 'deliveryStarted', id: secondId })

    expect(delivery.ok).toBe(over)
    if (!over) expect(delivery).toEqual({ ok: false, reason: 'invalid-transition' })
  }

  expect(nextDeliverable(initialState)).toBeNull()
})

test('transitions never mutate their input, for accepted or rejected events', () => {
  for (const session of variants) {
    const state = Object.freeze({
      sessions: Object.freeze([Object.freeze({ ...session })]),
      nextSeq: 2,
    })

    const before = structuredClone(state)

    for (const event of [
      ...events,
      { type: 'started', id: secondId, startedAt: 20 } satisfies SessionEvent,
    ]) {
      const result = transition(state, event)

      expect(state).toEqual(before)

      if (result.ok) {
        expect(result.state).not.toBe(state)
        expect(result.state.sessions).not.toBe(state.sessions)
      }
    }
  }
})

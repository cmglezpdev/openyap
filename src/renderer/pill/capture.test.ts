import { afterEach, expect, test, vi } from 'vitest'
import { intents } from '../../shared/ipc'
import type { RecordingSound } from '../../shared/sounds'
import { createCapture } from './capture'

const id = intents.captureFailed.parse({ id: crypto.randomUUID(), error: 'fixture' }).id
const otherId = intents.captureFailed.parse({ id: crypto.randomUUID(), error: 'fixture' }).id
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function harness(sound: RecordingSound = 'felt') {
  const play = vi.fn(async () => {})
  const getUserMedia = vi.fn(() => new Promise<MediaStream>(() => {}))
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  const capture = createCapture({ captureFinished: vi.fn(), captureFailed: vi.fn() }, vi.fn(), { selected: () => sound, play })
  return { capture, play, getUserMedia }
}

test('start plays the selected cue before microphone acquisition', () => {
  const h = harness('thock')
  h.capture.command({ type: 'start', id, cue: 'now' })
  expect(h.play).toHaveBeenCalledExactlyOnceWith('thock', 'start')
  expect(h.play.mock.invocationCallOrder[0]).toBeLessThan(h.getUserMedia.mock.invocationCallOrder[0] ?? 0)
})

test('stop plays once for the recording in progress, including pending microphone access', () => {
  const h = harness('pop')
  h.capture.command({ type: 'stop', id })
  h.capture.command({ type: 'start', id, cue: 'now' })
  h.capture.command({ type: 'stop', id: otherId })
  h.capture.command({ type: 'stop', id })
  h.capture.command({ type: 'stop', id })
  expect(h.play.mock.calls).toEqual([['pop', 'start'], ['pop', 'stop']])
})

test('cancel plays no cue and later stop commands for that recording are ignored', () => {
  const h = harness()
  h.capture.command({ type: 'start', id, cue: 'now' })
  h.play.mockClear()
  h.capture.command({ type: 'cancel', id })
  h.capture.command({ type: 'stop', id })
  expect(h.play).not.toHaveBeenCalled()
})

test('Off plays nothing for start, stop, or cancel', () => {
  const h = harness('off')
  h.capture.command({ type: 'start', id, cue: 'now' })
  h.capture.command({ type: 'stop', id })
  h.capture.command({ type: 'cancel', id })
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
  h.capture.command({ type: 'cancel', id })
  vi.advanceTimersByTime(1000)
  expect(h.play).not.toHaveBeenCalled()
})

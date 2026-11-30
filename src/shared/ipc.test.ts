import { expect, test } from 'vitest'
import { intents } from './ipc'

const audio = {
  id: '00000000-0000-4000-8000-000000000001',
  audio: new Uint8Array([1]),
  mimeType: 'audio/webm;codecs=opus',
}

test('capture IPC accepts WebM bytes and rejects paths, empty audio, wrong MIME, and extra fields', () => {
  expect(intents.captureFinished.safeParse(audio).success).toBe(true)
  for (const input of [
    { ...audio, id: '../../recordings/escape' },
    { ...audio, audio: new Uint8Array() },
    { ...audio, mimeType: 'text/plain' },
    { ...audio, extra: 'value' },
    { ...audio, audio: [1, 2, 3] },
  ])
    expect(intents.captureFinished.safeParse(input).success).toBe(false)
})

test('capture IPC caps audio at 100 MiB', () => {
  expect(
    intents.captureFinished.safeParse({ ...audio, audio: new Uint8Array(100 * 1024 * 1024 + 1) })
      .success,
  ).toBe(false)
})

test('drag IPC rejects non-finite and excessive movement', () => {
  expect(intents.dragMove.safeParse({ dx: -100, dy: 80 }).success).toBe(true)

  for (const dx of [Infinity, NaN, 20001, -20001, '100']) {
    expect(intents.dragMove.safeParse({ dx, dy: 0 }).success).toBe(false)
  }
})

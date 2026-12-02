import { expect, test } from 'vitest'
import {
  capsuleSize,
  processingLabels,
  noticeExpanded,
  noticeHeight,
  noticeTextHeight,
  pillWindowSize,
  windowMargin,
} from './pill'
import type { PillNotice } from './pill'

const idle = { kind: 'idle' } as const
const long = 'Provider returned 429 Too Many Requests, retry the audio from History. '.repeat(8)
const error = (message: string): PillNotice => ({ kind: 'error', message })

test('every window side carries the motion margin around the capsule', () => {
  expect(pillWindowSize(idle)).toEqual({
    width: 104 + 2 * windowMargin,
    height: 30 + 2 * windowMargin,
  })

  expect(pillWindowSize({ kind: 'recording', id: 'a' as never })).toEqual({
    width: 128 + 2 * windowMargin,
    height: 36 + 2 * windowMargin + 8,
  })
})

test('an error notice takes one line until the pointer is over the pill', () => {
  const notice = error(long)
  const resting = pillWindowSize(idle, notice)
  const hovered = pillWindowSize(idle, notice, true)

  expect(noticeHeight(notice, false)).toBe(34)
  expect(resting.height).toBe(pillWindowSize(idle).height + 34 + 4)
  expect(hovered.height).toBeGreaterThan(resting.height)
  expect(hovered.width).toBe(resting.width)
})

test('the expanded notice is capped at ten lines and a setup hint always shows in full', () => {
  expect(noticeHeight(error('x'.repeat(5000)), true)).toBe(10 * 16 + 18)
  expect(noticeHeight(error('short'), true)).toBe(34)
  expect(noticeHeight(error('one\ntwo\nthree'), true)).toBe(3 * 16 + 18)

  const setup: PillNotice = {
    kind: 'setup',
    message: 'Set up a transcription API key in Settings first.',
  }

  expect(noticeExpanded(setup, false)).toBe(true)
  expect(noticeExpanded(error('a'), false)).toBe(false)
  expect(pillWindowSize(idle, setup)).toEqual(pillWindowSize(idle, setup, true))
})

test('the notice text never grows past the room the window reserves for it', () => {
  for (const hovered of [false, true]) {
    for (const message of ['a', long, 'W'.repeat(900), 'a\n'.repeat(40)]) {
      const notice = error(message)
      const room = pillWindowSize(idle, notice, hovered).height - pillWindowSize(idle).height - 4

      expect(room).toBe(noticeTextHeight(notice, noticeExpanded(notice, hovered)) + 18)
    }
  }
})

test('each processing label reserves its own width before rendering', () => {
  for (const status of Object.values(processingLabels)) {
    const presentation = { kind: 'processing', state: 'transcribing', ...status } as const

    expect(capsuleSize(presentation)).toEqual({ width: status.width, height: 34 })

    expect(pillWindowSize(presentation)).toEqual({
      width: Math.ceil(status.width) + 2 * windowMargin,
      height: 34 + 2 * windowMargin + 8,
    })
  }
})

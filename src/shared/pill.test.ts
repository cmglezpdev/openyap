import { expect, test } from 'vitest'
import { doneSummary, noticeExpanded, noticeHeight, noticeTextHeight, pillWindowSize } from './pill'
import type { PillNotice } from './pill'

const idle = { kind: 'idle' } as const
const long = 'Provider returned 429 Too Many Requests, retry the audio from History. '.repeat(8)
const error = (message: string): PillNotice => ({ kind: 'error', message })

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
    message: 'Choose a speech to text model first.',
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

test('a narrow notch strip reserves enough room for its wrapped notice and folds back', async () => {
  const { notchContentHeight } = await import('./pill')
  const placement = { kind: 'notch', layout: 'corner', camera: null } as const
  const setup = { kind: 'setup', message: 'Choose a speech to text model first.' } as const

  expect(notchContentHeight(placement, null, false)).toBe(34)
  expect(notchContentHeight(placement, setup, false)).toBe(34 + noticeHeight(setup, true, 220))

  expect(notchContentHeight(placement, setup, false)).toBeGreaterThan(
    34 + noticeHeight(setup, true),
  )

  expect(notchContentHeight(placement, error(long), false)).toBe(34 + 34)
  expect(notchContentHeight(placement, error(long), true)).toBe(34 + 178)
})

const transcription = {
  kind: 'transcription',
  words: 250,
  costUsd: 0.03,
} as const

const cleanup = { kind: 'cleanup', words: 240, costUsd: 0.004 } as const
const cleaned = { cleaned: true }

test('done summary prefers cleanup words and sums the full session cost', () => {
  expect(doneSummary([transcription, cleanup], cleaned)).toEqual({ words: 240, costUsd: 0.034 })
  expect(doneSummary([transcription], cleaned)).toEqual({ words: 250, costUsd: 0.03 })
})

test('done summary never reports a partial cost or replaces unknown cleanup words', () => {
  expect(doneSummary([transcription, { ...cleanup, words: null, costUsd: null }], cleaned)).toEqual(
    {
      words: null,
      costUsd: null,
    },
  )

  expect(doneSummary([{ ...transcription, words: null, costUsd: 0 }], cleaned)).toEqual({
    words: null,
    costUsd: 0,
  })

  expect(doneSummary([cleanup], cleaned)).toEqual({ words: 240, costUsd: 0.004 })
  expect(doneSummary([], cleaned)).toEqual({ words: null, costUsd: null })
})

test('done summary counts the raw transcript when cleanup was rejected, and still charges for it', () => {
  expect(doneSummary([transcription, { ...cleanup, words: 0 }], { cleaned: false })).toEqual({
    words: 250,
    costUsd: 0.034,
  })
})

import { afterEach, expect, test, vi } from 'vitest'
import { createPillReloader, pillReloadTimeouts } from './pill-reload'

afterEach(() => {
  vi.useRealTimers()
})

function crashAndWait(reloader: ReturnType<typeof createPillReloader>, loads: () => number) {
  const before = loads()
  let waited = 0

  reloader.crashed()

  while (loads() === before) {
    vi.advanceTimersByTime(100)
    waited += 100
  }

  return waited
}

test('a page that keeps crashing waits twice as long each time, up to the longest pause', () => {
  vi.useFakeTimers()

  let loads = 0
  const reloader = createPillReloader(() => loads++)
  const waits = Array.from({ length: 8 }, () => crashAndWait(reloader, () => loads))

  expect(waits).toEqual([500, 1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000])
})

test('a crash long after the last one waits the first pause again', () => {
  vi.useFakeTimers()

  let loads = 0
  const reloader = createPillReloader(() => loads++)

  crashAndWait(reloader, () => loads)
  crashAndWait(reloader, () => loads)
  vi.advanceTimersByTime(pillReloadTimeouts.stableMs)

  expect(crashAndWait(reloader, () => loads)).toBe(pillReloadTimeouts.firstMs)
})

test('a closed pill is not loaded again', () => {
  vi.useFakeTimers()

  let loads = 0
  const reloader = createPillReloader(() => loads++)

  reloader.crashed()
  reloader.dispose()
  vi.advanceTimersByTime(pillReloadTimeouts.maxMs)

  expect(loads).toBe(0)
})

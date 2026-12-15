import { expect, test } from 'vitest'
import { createTapeBuffer } from './tape-buffer'

test('the tape starts silent and new levels enter at the right at a fixed rate', () => {
  const tape = createTapeBuffer(10, 3)

  expect(tape.read()).toEqual(Array(30).fill(0))
  expect(tape.sample(0.5, 0)).toBe(true)
  expect(tape.sample(1, 50)).toBe(false)
  expect(tape.read().at(-1)).toBe(0.5)
  expect(tape.sample(1, 100)).toBe(true)
  expect(tape.read().slice(-2)).toEqual([0.5, 1])
})

test('levels scroll left and the tape retains only the last three seconds', () => {
  const tape = createTapeBuffer(10, 3)

  for (let sample = 0; sample <= 40; sample++) tape.sample(sample / 100, sample * 100)

  expect(tape.read()).toHaveLength(30)
  expect(tape.read()[0]).toBeCloseTo(0.11)
  expect(tape.read().at(-1)).toBeCloseTo(0.4)
})

test('sampling catches up after a pause, clamps levels, and never grows the buffer', () => {
  const tape = createTapeBuffer(10, 3)

  tape.sample(-1, 0)
  expect(tape.read().at(-1)).toBe(0)
  tape.sample(2, 60_000)
  expect(tape.read()).toEqual(Array(30).fill(1))
  tape.sample(0.5, 60_050)
  expect(tape.read().at(-1)).toBe(1)
})

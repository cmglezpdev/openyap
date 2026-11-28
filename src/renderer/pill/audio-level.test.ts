import { expect, test } from 'vitest'
import { hasAudibleSignal, peakLevel, silenceThreshold } from './audio-level'

test('only digital or near digital silence falls below the silence threshold', () => {
  expect(peakLevel(new Float32Array(1024))).toBe(0)
  expect(hasAudibleSignal(3 / 32768)).toBe(false)
  expect(hasAudibleSignal(silenceThreshold)).toBe(true)
  expect(hasAudibleSignal(0.001)).toBe(true)
})

test('the peak level includes negative samples and the loudest sample in the capture', () => {
  expect(peakLevel(new Float32Array([0, 0.05, -0.25, 0.1]))).toBe(0.25)
})

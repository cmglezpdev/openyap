import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

test('the peak worklet reports its first silent measurement, then only growing peaks', async () => {
  const postMessage = vi.fn()
  let meter: { process(inputs: Float32Array[][]): boolean } | undefined

  vi.stubGlobal(
    'AudioWorkletProcessor',
    class {
      port = { postMessage }
    },
  )

  vi.stubGlobal(
    'registerProcessor',
    (_name: string, Processor: new () => NonNullable<typeof meter>) => {
      meter = new Processor()
    },
  )

  await import('./peak-meter')
  meter?.process([[new Float32Array([0, 0])]])
  meter?.process([[new Float32Array([0, 0])]])
  meter?.process([[new Float32Array([0.5])]])
  expect(postMessage.mock.calls).toEqual([[0], [0.5]])
})

import { expect, test } from 'vitest'
import { block, element, webm } from './recording.fixture'
import { recordingSeconds } from './recording-seconds'

test('uses the final Opus packet end across unknown-size clusters and ignores header duration and codec delay', () => {
  expect(recordingSeconds(webm())).toBeCloseTo(2.1, 10)
})

test('scales cluster and signed block timestamps, but not Opus packet duration', () => {
  expect(recordingSeconds(webm(2_000_000))).toBeCloseTo(4.08, 10)
})

const frameMilliseconds = [
  10, 20, 40, 60, 10, 20, 40, 60, 10, 20, 40, 60, 10, 20, 10, 20, 2.5, 5, 10, 20, 2.5, 5, 10, 20,
  2.5, 5, 10, 20, 2.5, 5, 10, 20,
]

test.each(frameMilliseconds.map((milliseconds, config) => ({ config, milliseconds })))(
  'reads Opus config $config with one, two and counted frames',
  ({ config, milliseconds }) => {
    for (const { code, frames } of [
      { code: 0, frames: 1 },
      { code: 1, frames: 2 },
      { code: 2, frames: 2 },
      { code: 3, frames: milliseconds === 60 ? 2 : 3 },
    ]) {
      const audio = new Uint8Array([
        ...element([0x1a, 0x45, 0xdf, 0xa3], []),
        ...element(
          [0x18, 0x53, 0x80, 0x67],
          element(
            [0x1f, 0x43, 0xb6, 0x75],
            [
              ...element([0xe7], [0]),
              ...block(0, [(config << 3) | code, code === 3 ? 0x80 | frames : 0, 0, 0, 0]),
            ],
          ),
        ),
      ])

      expect(recordingSeconds(audio)).toBeCloseTo((milliseconds * frames) / 1000, 10)
    }
  },
)

test('returns null for unsupported, empty or incomplete recordings', () => {
  const audio = webm()

  for (const invalid of [
    new Uint8Array(),
    new Uint8Array([1, 2, 3, 4]),
    new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]),
    new Uint8Array(element([0x1a, 0x45, 0xdf, 0xa3], [])),
    Buffer.from('RIFF\0\0\0\0WAVE'),
    audio.subarray(0, audio.length - 1),
    new Uint8Array([...audio, 0xa3]),
    new Uint8Array([...audio, 0xa3, 0x82, 0]),
    new Uint8Array([...audio, 0]),
    new Uint8Array([...audio, ...block(0, [])]),
    new Uint8Array([...audio, ...block(0, [0x03])]),
  ]) {
    expect(recordingSeconds(invalid)).toBeNull()
  }
})

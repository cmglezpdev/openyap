import { expect, test } from 'vitest'
import { toOgg } from './ogg'
import { block, element, opusHead, webm } from './recording.fixture'

/** Reads an Ogg file as RFC 3533 describes it, and checks the CRC of each page bit by bit. */
function readOgg(file: Uint8Array) {
  const bytes = Buffer.from(file)
  const pages: { flags: number; samples: number; sequence: number }[] = []
  const packets: number[][] = []
  let packet: number[] = []
  let offset = 0

  while (offset < bytes.length) {
    expect(bytes.toString('latin1', offset, offset + 4)).toBe('OggS')

    const segments = bytes.subarray(offset + 27, offset + 27 + bytes.readUInt8(offset + 26))
    const body = offset + 27 + segments.length
    const end = segments.reduce((sum, size) => sum + size, body)
    let crc = 0

    for (let index = offset; index < end; index++) {
      const isChecksum = index >= offset + 22 && index < offset + 26

      crc ^= (isChecksum ? 0 : bytes.readUInt8(index)) << 24
      for (let bit = 0; bit < 8; bit++) crc = crc < 0 ? (crc << 1) ^ 0x04c11db7 : crc << 1
    }

    expect(bytes.readUInt32LE(offset + 22)).toBe(crc >>> 0)

    pages.push({
      flags: bytes.readUInt8(offset + 5),
      samples: Number(bytes.readBigUInt64LE(offset + 6)),
      sequence: bytes.readUInt32LE(offset + 18),
    })

    let start = body

    for (const size of segments) {
      packet.push(...bytes.subarray(start, start + size))
      start += size

      if (size < 255) {
        packets.push(packet)
        packet = []
      }
    }

    offset = end
  }

  return { pages, packets }
}

test('moves the Opus head and every packet of a recording into Ogg pages', () => {
  const { pages, packets } = readOgg(toOgg(webm()))

  expect(packets).toEqual([
    opusHead,
    [...Buffer.from('OpusTags'), 7, 0, 0, 0, ...Buffer.from('OpenYap'), 0, 0, 0, 0],
    [0x98, 0],
    [0x1b, 0xc2, 0, 0, 0],
  ])

  // 20 ms and 120 ms of audio, in samples at 48 kHz.
  expect(pages).toEqual([
    { flags: 2, samples: 0, sequence: 0 },
    { flags: 0, samples: 0, sequence: 1 },
    { flags: 4, samples: 6720, sequence: 2 },
  ])
})

test('splits a long recording into pages and keeps packets of any length whole', () => {
  // One 20 ms packet each. One Ogg segment holds 255 bytes, and one page holds 255 segments.
  const sent = Array.from({ length: 120 }, (_, index) => {
    const bytes = index < 50 ? ([254, 255, 256, 1200][index % 4] ?? 0) : 2550

    return [0x98, ...Array.from({ length: bytes - 1 }, () => index)]
  })

  const sized = (id: number[], data: number[]) => [
    ...id,
    0x10 | (data.length >> 24),
    (data.length >> 16) & 0xff,
    (data.length >> 8) & 0xff,
    data.length & 0xff,
    ...data,
  ]

  const { pages, packets } = readOgg(
    toOgg(
      new Uint8Array([
        ...element([0x1a, 0x45, 0xdf, 0xa3], []),
        ...sized(
          [0x18, 0x53, 0x80, 0x67],
          [
            ...element([0x16, 0x54, 0xae, 0x6b], element([0xae], element([0x63, 0xa2], opusHead))),
            ...sized(
              [0x1f, 0x43, 0xb6, 0x75],
              [
                ...element([0xe7], [0]),
                ...sent.flatMap((data, index) => sized([0xa3], block(index * 20, data).slice(2))),
              ],
            ),
          ],
        ),
      ]),
    ),
  )

  expect(packets.slice(2)).toEqual(sent)

  // The first page ends at one second, and the next three at 23 packets of 11 segments.
  expect(pages.slice(2).map(({ samples }) => samples)).toEqual([
    48_000, 70_080, 92_160, 114_240, 115_200,
  ])

  expect(pages.map(({ sequence }) => sequence)).toEqual([0, 1, 2, 3, 4, 5, 6])
})

test('returns audio that is not a complete WebM recording with an Opus head as it is', () => {
  const recording = webm()

  const headless = new Uint8Array([
    ...element([0x1a, 0x45, 0xdf, 0xa3], []),
    ...element(
      [0x18, 0x53, 0x80, 0x67],
      element([0x1f, 0x43, 0xb6, 0x75], [...element([0xe7], [0]), ...block(0, [0x98, 0])]),
    ),
  ])

  for (const audio of [
    Buffer.from('RIFF\0\0\0\0WAVE'),
    Buffer.from('OggS'),
    recording.subarray(0, recording.length - 1),
    headless,
  ]) {
    expect(toOgg(audio)).toBe(audio)
  }
})

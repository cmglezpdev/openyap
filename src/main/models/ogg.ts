import { readWebm } from './webm'

const samplesPerSecond = 48_000
const maxSegments = 255
const segmentBytes = 255

const firstPage = 0x02
const lastPage = 0x04

// Ogg's own CRC-32: polynomial 0x04c11db7, not reflected, starting from zero.
const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte << 24

  for (let bit = 0; bit < 8; bit++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1

  return crc
})

function checksum(page: Uint8Array): number {
  let crc = 0

  for (const byte of page) crc = (crc << 8) ^ (crcTable[((crc >>> 24) ^ byte) & 0xff] ?? 0)

  return crc >>> 0
}

const segmentsOf = (packet: Uint8Array): number => Math.floor(packet.length / segmentBytes) + 1

/** RFC 3533, section 6. `samples` counts the audio up to the end of this page. */
function page(
  packets: readonly Uint8Array[],
  { flags, samples, sequence }: { flags: number; samples: number; sequence: number },
): Buffer {
  const segments = packets.flatMap((packet) => [
    ...Array.from({ length: segmentsOf(packet) - 1 }, () => segmentBytes),
    packet.length % segmentBytes,
  ])

  const header = Buffer.alloc(27)

  header.write('OggS')
  header.writeUInt8(flags, 5)
  header.writeBigUInt64LE(BigInt(samples), 6)
  header.writeUInt32LE(1, 14)
  header.writeUInt32LE(sequence, 18)
  header.writeUInt8(segments.length, 26)

  const bytes = Buffer.concat([header, Buffer.from(segments), ...packets])

  bytes.writeUInt32LE(checksum(bytes), 22)

  return bytes
}

function tags(): Buffer {
  const vendor = Buffer.from('OpenYap')
  const bytes = Buffer.alloc(8 + 4 + vendor.length + 4)

  bytes.write('OpusTags')
  bytes.writeUInt32LE(vendor.length, 8)
  vendor.copy(bytes, 12)

  return bytes
}

/**
 * Moves the Opus packets of a WebM recording into an Ogg file (RFC 7845), without encoding them again.
 * Chromium records no Ogg, and some speech models refuse WebM. Any other audio comes back as it is.
 */
export function toOgg(audio: Uint8Array): Uint8Array {
  const recording = readWebm(audio)

  if (!recording?.head || recording.packets.length === 0) return audio

  const pages = [
    page([recording.head], { flags: firstPage, samples: 0, sequence: 0 }),
    page([tags()], { flags: 0, samples: 0, sequence: 1 }),
  ]

  let pending: Uint8Array[] = []
  let segments = 0
  let pageSamples = 0
  let samples = 0

  const flush = (flags: number): void => {
    pages.push(page(pending, { flags, samples, sequence: pages.length }))
    pending = []
    segments = 0
    pageSamples = 0
  }

  for (const { data, duration } of recording.packets) {
    const needed = segmentsOf(data)

    if (pending.length && (segments + needed > maxSegments || pageSamples >= samplesPerSecond))
      flush(0)

    pending.push(data)
    segments += needed
    pageSamples += Math.round(duration * samplesPerSecond)
    samples += Math.round(duration * samplesPerSecond)
  }

  flush(lastPage)

  return Buffer.concat(pages)
}

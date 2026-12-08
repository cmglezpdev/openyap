const id = {
  segment: 0x18538067,
  info: 0x1549a966,
  timestampScale: 0x2ad7b1,
  cluster: 0x1f43b675,
  clusterTimestamp: 0xe7,
  blockGroup: 0xa0,
  block: 0xa1,
  simpleBlock: 0xa3,
}

const containers = [id.segment, id.info, id.cluster, id.blockGroup]

function vint(audio: DataView, offset: number, keepMarker = false) {
  if (offset >= audio.byteLength) return null

  const first = audio.getUint8(offset)

  if (!first) return null

  let mask = 0x80
  let length = 1

  while (!(first & mask)) {
    mask >>= 1
    length++
  }

  if (offset + length > audio.byteLength) return null

  let value = keepMarker ? first : first & (mask - 1)
  let unknown = value === mask - 1

  for (let index = 1; index < length; index++) {
    const byte = audio.getUint8(offset + index)

    value = value * 256 + byte
    unknown = unknown && byte === 0xff
  }

  if (!Number.isSafeInteger(value) && !unknown) return null

  return { value, length, unknown }
}

export function recordingSeconds(audio: Uint8Array): number | null {
  if (audio[0] !== 0x1a || audio[1] !== 0x45 || audio[2] !== 0xdf || audio[3] !== 0xa3) return null

  const view = new DataView(audio.buffer, audio.byteOffset, audio.byteLength)
  let offset = 0
  let scale = 1_000_000
  let cluster = 0
  let seconds: number | null = null

  while (offset < audio.length) {
    const element = vint(view, offset, true)

    if (!element || element.length > 4) return null

    const size = vint(view, offset + element.length)

    if (!size) return null

    const start = offset + element.length + size.length

    if (!size.unknown && size.value > audio.length - start) return null
    if (containers.includes(element.value)) {
      if (element.value === id.cluster) cluster = 0

      offset = start
      continue
    }
    if (size.unknown) return null

    const end = start + size.value

    if (element.value === id.timestampScale || element.value === id.clusterTimestamp) {
      if (size.value < 1 || size.value > 8) return null

      let value = 0

      for (let index = start; index < end; index++) value = value * 256 + view.getUint8(index)
      if (!Number.isSafeInteger(value)) return null
      if (element.value === id.clusterTimestamp) cluster = value
      else {
        if (!value) return null

        scale = value
      }
    }
    if (element.value === id.simpleBlock || element.value === id.block) {
      const track = vint(view, start)

      if (!track) return null

      const timestamp = start + track.length
      const packet = timestamp + 3

      if (packet >= end || (view.getUint8(timestamp + 2) & 0x06) !== 0) return null

      const relative = view.getInt16(timestamp)
      const toc = view.getUint8(packet)
      const config = toc >> 3
      const code = toc & 3

      // Opus frame sizes by TOC config, RFC 6716 table 2.
      const frameMs =
        config < 12
          ? config % 4 === 3
            ? 60
            : 10 * 2 ** (config % 4)
          : config < 16
            ? 10 * 2 ** (config % 2)
            : 2.5 * 2 ** (config % 4)

      if (code === 3 && packet + 1 >= end) return null

      const frames = code === 0 ? 1 : code === 3 ? view.getUint8(packet + 1) & 0x3f : 2

      if (!frames) return null

      seconds = ((cluster + relative) * scale) / 1_000_000_000 + (frameMs * frames) / 1000
    }

    offset = end
  }

  return seconds !== null && Number.isFinite(seconds) && seconds > 0 ? seconds : null
}

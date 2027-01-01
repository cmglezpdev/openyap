export function element(id: number[], data: number[], unknown = false): number[] {
  const size = unknown ? [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff] : [0x80 | data.length]

  return [...id, ...size, ...data]
}

export function block(timestamp: number, packet: number[], id = 0xa3): number[] {
  return element([id], [0x40, 0x01, (timestamp >> 8) & 0xff, timestamp & 0xff, 0, ...packet])
}

/** Mono at 48 kHz, as Chromium writes it. */
export const opusHead = [...Buffer.from('OpusHead'), 1, 1, 0, 0, 0x80, 0xbb, 0, 0, 0, 0, 0]

export function webm(scale?: number): Uint8Array {
  const info = element(
    [0x15, 0x49, 0xa9, 0x66],
    [
      ...(scale === undefined
        ? []
        : element([0x2a, 0xd7, 0xb1], [(scale >> 16) & 0xff, (scale >> 8) & 0xff, scale & 0xff])),
      ...element([0x44, 0x89], [0x3f, 0xf0, 0, 0, 0, 0, 0, 0]),
    ],
  )

  return new Uint8Array([
    ...element([0x1a, 0x45, 0xdf, 0xa3], []),
    ...element(
      [0x18, 0x53, 0x80, 0x67],
      [
        ...info,
        ...element(
          [0x16, 0x54, 0xae, 0x6b],
          element(
            [0xae],
            [...element([0x56, 0xaa], [0x60, 0x80, 0xa3]), ...element([0x63, 0xa2], opusHead)],
          ),
        ),
        ...element(
          [0x1f, 0x43, 0xb6, 0x75],
          [...element([0xe7], [0]), ...block(20, [0x98, 0])],
          true,
        ),
        ...element(
          [0x1f, 0x43, 0xb6, 0x75],
          [
            ...element([0xe7], [0x07, 0xd0]),
            ...element([0xa0], block(-20, [0x1b, 0xc2, 0, 0, 0], 0xa1)),
          ],
          true,
        ),
      ],
      true,
    ),
  ])
}

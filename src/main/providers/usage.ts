import { z } from 'zod'

const costMetadata = z.object({ gateway: z.object({ cost: z.union([z.number(), z.string()]) }) })

export function readCost(metadata: unknown): number | null {
  const parsed = costMetadata.safeParse(metadata)

  if (!parsed.success) return null

  const value = parsed.data.gateway.cost

  if (typeof value === 'string' && !value.trim()) return null

  const amount = Number(value)

  return Number.isFinite(amount) && amount >= 0 ? amount : null
}

const tokens = z.object({
  input_tokens: z.number().int().nonnegative().optional(),
  output_tokens: z.number().int().nonnegative().optional(),
})

export function readTranscriptionTokens(usage: unknown) {
  const parsed = tokens.safeParse(usage)

  return {
    inputTokens: parsed.success ? (parsed.data.input_tokens ?? null) : null,
    outputTokens: parsed.success ? (parsed.data.output_tokens ?? null) : null,
  }
}

export function recordingSeconds(audio: Uint8Array): number | null {
  const view = new DataView(audio.buffer, audio.byteOffset, audio.byteLength)
  const tag = (offset: number) => String.fromCharCode(...audio.subarray(offset, offset + 4))

  if (audio.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null
  if (view.getUint32(4, true) + 8 !== audio.length) return null

  let bytesPerSecond: number | null = null
  let blockSize = 0
  let dataSize: number | null = null

  for (let offset = 12; offset + 8 <= audio.length;) {
    const size = view.getUint32(offset + 4, true)

    if (offset + 8 + size > audio.length) return null
    if (tag(offset) === 'fmt ' && size >= 16) {
      const format = view.getUint16(offset + 8, true)

      if (format !== 1 && format !== 3) return null

      const channels = view.getUint16(offset + 10, true)
      const rate = view.getUint32(offset + 12, true)

      blockSize = view.getUint16(offset + 20, true)

      const bits = view.getUint16(offset + 22, true)

      if (!channels || !rate || !bits || blockSize !== (channels * bits) / 8) return null

      bytesPerSecond = view.getUint32(offset + 16, true)
      if (bytesPerSecond !== rate * blockSize) return null
    }
    if (tag(offset) === 'data') dataSize = size

    offset += 8 + size + (size % 2)
  }

  return bytesPerSecond && dataSize && dataSize % blockSize === 0 ? dataSize / bytesPerSecond : null
}

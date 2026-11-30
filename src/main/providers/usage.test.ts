import { expect, test } from 'vitest'
import { readCost, recordingSeconds } from './usage'
import { transcribe, clean } from './operations'
import { providers } from './index'
import { providerServer } from './test-server'

test.each([
  undefined,
  null,
  {},
  { gateway: null },
  { gateway: { cost: '' } },
  { gateway: { cost: ' ' } },
  { gateway: { cost: -1 } },
  { gateway: { cost: 'NaN' } },
  { gateway: { cost: Infinity } },
  { gateway: { cost: true } },
])('unknown or invalid cost stays null: %j', (metadata) => {
  expect(readCost(metadata)).toBeNull()
})

test.each([0, '0', 0.0123, '0.0123'])(
  'parses a reported cost, including a real zero: %j',
  (cost) => {
    expect(readCost({ gateway: { cost } })).toBe(Number(cost))
  },
)

function wav() {
  const audio = Buffer.alloc(44 + 32000)

  audio.write('RIFF')
  audio.writeUInt32LE(audio.length - 8, 4)
  audio.write('WAVEfmt ', 8)
  audio.writeUInt32LE(16, 16)
  audio.writeUInt16LE(1, 20)
  audio.writeUInt16LE(1, 22)
  audio.writeUInt32LE(16000, 24)
  audio.writeUInt32LE(32000, 28)
  audio.writeUInt16LE(2, 32)
  audio.writeUInt16LE(16, 34)
  audio.write('data', 36)
  audio.writeUInt32LE(32000, 40)

  return audio
}

test('reads exact PCM WAV duration and rejects truncated or unsupported recordings', () => {
  expect(recordingSeconds(wav())).toBe(1)
  expect(recordingSeconds(wav().subarray(0, 50))).toBeNull()
  expect(recordingSeconds(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))).toBeNull()

  const invalid = wav()

  invalid.writeUInt32LE(0, 28)
  expect(recordingSeconds(invalid)).toBeNull()
})

test('SDK metadata supplies cost for both operations; duration prefers the provider and falls back to exact WAV', async () => {
  const options = {
    transcriptionCost: '0.01',
    cleanupCost: 0.002,
    audioSeconds: 5 as number | null,
  }

  const server = await providerServer('gateway', options)

  try {
    const client = providers.gateway({ apiKey: 'fixture-1234', baseUrl: server.url })

    expect(await transcribe(client, 'whisper', wav())).toMatchObject({
      costUsd: 0.01,
      audioSeconds: 5,
      inputTokens: 12,
      outputTokens: 3,
    })

    expect(
      await clean(client, 'cleanup', { rawText: 'hi', prompt: 'Clean', dictionary: [] }),
    ).toMatchObject({ costUsd: 0.002, inputTokens: 10, outputTokens: 3, audioSeconds: null })

    options.audioSeconds = null
    expect((await transcribe(client, 'whisper', wav())).audioSeconds).toBe(1)

    expect(
      (await transcribe(client, 'whisper', new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))).audioSeconds,
    ).toBeNull()
  } finally {
    await server.close()
  }
})

import { expect, test } from 'vitest'
import { MockTranscriptionModelV4 } from 'ai/test'
import { recordingSeconds } from './recording-seconds'
import { providers } from './index'
import { Gateway } from './gateway'
import { OpenRouter } from './openrouter'
import { providerServer } from './test-server'

/** A transcription model that reports this provider metadata and no usage. */
const reporting = (metadata: unknown) =>
  new MockTranscriptionModelV4({
    doGenerate: async () => ({
      text: 'hello',
      segments: [],
      language: undefined,
      durationInSeconds: 1,
      warnings: [],
      response: { timestamp: new Date(), modelId: 'model' },
      providerMetadata: metadata as never,
    }),
  })

class GatewayReporting extends Gateway {
  constructor(private readonly metadata: unknown) {
    super({ apiKey: '', baseUrl: null })
  }

  protected override transcriptionModel() {
    return reporting(this.metadata)
  }
}

class OpenRouterReporting extends OpenRouter {
  constructor(private readonly metadata: unknown) {
    super({ apiKey: '', baseUrl: null })
  }

  protected override transcriptionModel() {
    return reporting(this.metadata)
  }
}

/** The cost that each adapter reads from a transcription that reports this metadata. */
const reportedCosts = (metadata: unknown) =>
  Promise.all(
    [new GatewayReporting(metadata), new OpenRouterReporting(metadata)].map(
      async (provider) => (await provider.transcribe('model', new Uint8Array())).costUsd,
    ),
  )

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
  { openrouter: { cost: -1 } },
  { other: { cost: 1 } },
])('unknown or invalid cost stays null: %j', async (metadata) => {
  expect(await reportedCosts(metadata)).toEqual([null, null])
})

test.each([0, '0', 0.0123, '0.0123'])(
  'parses a reported cost, including a real zero: %j',
  async (cost) => {
    expect((await reportedCosts({ gateway: { cost } }))[0]).toBe(Number(cost))
    expect((await reportedCosts({ openrouter: { cost } }))[1]).toBe(Number(cost))
  },
)

function element(id: number[], data: number[], unknown = false): number[] {
  const size = unknown ? [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff] : [0x80 | data.length]

  return [...id, ...size, ...data]
}

function block(timestamp: number, packet: number[], id = 0xa3): number[] {
  return element([id], [0x40, 0x01, (timestamp >> 8) & 0xff, timestamp & 0xff, 0, ...packet])
}

function webm(scale?: number): Uint8Array {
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
        ...element([0x16, 0x54, 0xae, 0x6b], element([0x56, 0xaa], [0x60, 0x80, 0xa3])),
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

test('SDK metadata supplies cost for both operations; duration prefers the provider and falls back to WebM packet duration', async () => {
  const options = {
    transcriptionCost: '0.01',
    cleanupCost: 0.002,
    audioSeconds: 5 as number | null,
  }

  const server = await providerServer('gateway', options)

  try {
    const client = providers.gateway({ apiKey: 'fixture-1234', baseUrl: server.url })

    expect(await client.transcribe('whisper', webm())).toMatchObject({
      costUsd: 0.01,
      audioSeconds: 5,
      inputTokens: 12,
      outputTokens: 3,
    })

    expect(
      await client.clean('cleanup', { rawText: 'hi', prompt: 'Clean', dictionary: [] }),
    ).toMatchObject({ costUsd: 0.002, inputTokens: 10, outputTokens: 3, audioSeconds: null })

    options.audioSeconds = null
    expect((await client.transcribe('whisper', webm())).audioSeconds).toBeCloseTo(2.1, 10)

    expect(
      (await client.transcribe('whisper', new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))).audioSeconds,
    ).toBeNull()
  } finally {
    await server.close()
  }
})

test('a cost in the usage of an OpenAI-compatible transcription stays unknown', async () => {
  const server = await providerServer('openai-compatible', { transcriptionCost: 12 })

  try {
    const client = providers['openai-compatible']({ apiKey: 'fixture-1234', baseUrl: server.url })

    expect((await client.transcribe('whisper-1', webm())).costUsd).toBeNull()
  } finally {
    await server.close()
  }
})

test('OpenRouter records the cost it reports for a transcription and a cleanup', async () => {
  const options: Parameters<typeof providerServer>[1] = {
    transcriptionCost: 0.0005,
    cleanupCost: 0.00002,
  }

  const server = await providerServer('openrouter', options)

  try {
    const client = providers.openrouter({ apiKey: 'fixture-1234', baseUrl: server.url })

    expect(await client.transcribe('openai/whisper-1', webm())).toMatchObject({
      costUsd: 0.0005,
      inputTokens: 12,
      outputTokens: 3,
    })

    expect(
      await client.clean('openai/gpt-4o-mini', { rawText: 'hi', prompt: 'Clean', dictionary: [] }),
    ).toMatchObject({ costUsd: 0.00002, inputTokens: 10, outputTokens: 3 })

    options.transcriptionCost = null
    options.cleanupCost = null

    expect((await client.transcribe('openai/whisper-1', webm())).costUsd).toBeNull()

    expect(
      (
        await client.clean('openai/gpt-4o-mini', {
          rawText: 'hi',
          prompt: 'Clean',
          dictionary: [],
        })
      ).costUsd,
    ).toBeNull()
  } finally {
    await server.close()
  }
})

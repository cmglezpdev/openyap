import { expect, test } from 'vitest'
import { providers } from './index'
import { providerAt } from './test-providers'
import { providerServer } from './test-server'

const transcription = { audio: new Uint8Array(), dictionary: [] }
const cleanup = { rawText: 'hi', prompt: 'Clean', dictionary: [] }

/** The cost of a transcription and of a cleanup, as the adapter reads them from this server. */
async function costs(
  kind: 'gateway' | 'openrouter',
  server: Awaited<ReturnType<typeof providerServer>>,
) {
  const client = providerAt(kind, server)

  return {
    transcription: (await client.transcriber('whisper').transcribe(transcription)).costUsd,
    cleanup: (await client.cleaner('cleanup').clean(cleanup)).costUsd,
  }
}

test.each(['gateway', 'openrouter'] as const)(
  'a reported cost that is not one stays unknown: %s',
  async (kind) => {
    const options: Parameters<typeof providerServer>[1] = {}
    const server = await providerServer(kind, options)

    try {
      for (const cost of [null, '', ' ', -1, 'NaN', true, {}]) {
        options.transcriptionCost = cost
        options.cleanupCost = cost

        expect(await costs(kind, server)).toEqual({ transcription: null, cleanup: null })
      }
    } finally {
      await server.close()
    }
  },
)

test.each([{ gateway: {} }, { openrouter: { cost: 1 } }])(
  'the gateway reads a cost only from its own metadata: %j',
  async (gatewayMetadata) => {
    const server = await providerServer('gateway', { gatewayMetadata })

    try {
      expect(await costs('gateway', server)).toEqual({ transcription: null, cleanup: null })
    } finally {
      await server.close()
    }
  },
)

function routedWith(credentialType: string) {
  return {
    modelAttempts: [
      { providerAttempts: [{ provider: 'anthropic', credentialType, success: true }] },
    ],
  }
}

test.each([
  { credentialType: 'byok', cost: '0', marketCost: '0.0000038', expected: 0.0000038 },
  { credentialType: 'system', cost: '0.0000011', marketCost: '0.0000013', expected: 0.0000011 },
])(
  "the gateway reports the market cost of a request on the user's own key: $credentialType",
  async ({ credentialType, cost, marketCost, expected }) => {
    const server = await providerServer('gateway', {
      gatewayMetadata: { gateway: { cost, marketCost, routing: routedWith(credentialType) } },
    })

    try {
      expect(await costs('gateway', server)).toEqual({ transcription: expected, cleanup: expected })
    } finally {
      await server.close()
    }
  },
)

test.each(['gateway', 'openrouter'] as const)(
  'parses a reported cost, including a real zero: %s',
  async (kind) => {
    const options: Parameters<typeof providerServer>[1] = {}
    const server = await providerServer(kind, options)

    try {
      for (const cost of [0, '0', 0.0123, '0.0123']) {
        options.transcriptionCost = cost
        options.cleanupCost = cost

        // OpenRouter reports the cost of a cleanup as a number.
        const cleanupCost = kind === 'openrouter' && typeof cost === 'string' ? null : Number(cost)

        expect(await costs(kind, server)).toEqual({
          transcription: Number(cost),
          cleanup: cleanupCost,
        })
      }
    } finally {
      await server.close()
    }
  },
)

test('the gateway reports the cost and the tokens of both operations, and the length of the audio when it knows it', async () => {
  const options = {
    transcriptionCost: '0.01',
    cleanupCost: 0.002,
    audioSeconds: 5 as number | null,
  }

  const server = await providerServer('gateway', options)

  try {
    const client = providerAt('gateway', server)
    const transcriber = client.transcriber('whisper')

    expect(await transcriber.transcribe(transcription)).toMatchObject({
      costUsd: 0.01,
      audioSeconds: 5,
      inputTokens: 12,
      outputTokens: 3,
    })

    expect(await client.cleaner('cleanup').clean(cleanup)).toEqual({
      text: 'Hello OpenYap.',
      costUsd: 0.002,
      inputTokens: 10,
      outputTokens: 3,
    })

    options.audioSeconds = null
    expect((await transcriber.transcribe(transcription)).audioSeconds).toBeNull()
    options.audioSeconds = 0
    expect((await transcriber.transcribe(transcription)).audioSeconds).toBeNull()
  } finally {
    await server.close()
  }
})

test('a cost in the usage of an OpenAI-compatible transcription stays unknown', async () => {
  const server = await providerServer('openai-compatible', { transcriptionCost: 12 })

  try {
    const client = providers['openai-compatible']({ apiKey: 'fixture-1234', baseUrl: server.url })

    expect((await client.transcriber('whisper-1').transcribe(transcription)).costUsd).toBeNull()
  } finally {
    await server.close()
  }
})

test('OpenRouter reports the tokens of a transcription and of a cleanup', async () => {
  const server = await providerServer('openrouter')

  try {
    const client = providerAt('openrouter', server)

    expect(await client.transcriber('openai/whisper-1').transcribe(transcription)).toMatchObject({
      inputTokens: 12,
      outputTokens: 3,
    })

    expect(await client.cleaner('openai/gpt-4o-mini').clean(cleanup)).toMatchObject({
      inputTokens: 10,
      outputTokens: 3,
    })
  } finally {
    await server.close()
  }
})

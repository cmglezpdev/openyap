import { expect, test, vi } from 'vitest'
import { providerInfo, providerKinds } from '@shared/providers'
import type { ProviderKind } from '@shared/providers'
import { providers } from './index'
import { cleanupRequest } from '@shared/cleanup/prompt'
import { redactProviderError } from './errors'
import { withKey } from './connect'
import { providerAt, providersAt, sourceAt } from './test-providers'
import { providerServer } from './test-server'
import type { ProviderRequest } from './test-server'

const audio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])

test.each(['gateway', 'openai-compatible'] as const)(
  'each adapter against a local HTTP server: %s',
  async (kind) => {
    const server = await providerServer(kind)
    const key = `${kind}-key-1234`

    try {
      const client = providerAt(kind, server, key)
      const models = await client.listModels()

      expect(models.map((model) => model.role)).toEqual(
        kind === 'gateway' ? ['transcription', 'cleanup', 'unknown'] : ['unknown', 'unknown'],
      )

      expect(
        (await client.transcriber('whisper-1').transcribe({ audio, dictionary: [] })).text,
      ).toBe('hello open yap')

      expect(
        await client.cleaner('cleanup-model').clean({
          rawText: 'hello open yap',
          prompt: 'Clean punctuation.',
          dictionary: ['OpenYap'],
        }),
      ).toMatchObject({ text: 'Hello OpenYap.' })

      const cleanup = JSON.parse(server.requests[2]?.body ?? '')

      expect(kind === 'gateway' ? cleanup.prompt : cleanup.messages).toEqual([
        { role: 'system', content: expect.stringContaining('Clean punctuation.') },
        {
          role: 'user',
          content:
            kind === 'gateway'
              ? [{ type: 'text', text: '<transcript>\nhello open yap\n</transcript>' }]
              : '<transcript>\nhello open yap\n</transcript>',
        },
      ])

      expect(server.requests.map((request) => request.path)).toEqual(
        kind === 'gateway'
          ? ['/models', '/transcription-model', '/language-model']
          : ['/models', '/audio/transcriptions', '/chat/completions'],
      )

      expect(server.requests.map((request) => request.method)).toEqual(['GET', 'POST', 'POST'])

      expect(
        server.requests.every(
          (request, index) =>
            request.headers.authorization ===
            (kind === 'gateway' && index === 0 ? undefined : `Bearer ${key}`),
        ),
      ).toBe(true)

      const transcription = server.requests[1]

      expect(transcription?.body).toContain(
        kind === 'gateway' ? Buffer.from(audio).toString('base64') : 'audio.webm',
      )

      if (kind === 'gateway') expect(transcription?.headers['ai-model-id']).toBe('whisper-1')
    } finally {
      await server.close()
    }
  },
)

async function vocabularyOf(kind: ProviderKind, { body, headers }: ProviderRequest) {
  if (kind === 'gateway')
    return Object.assign({}, ...Object.values(JSON.parse(body).providerOptions ?? {}))

  const form = await new Response(body, {
    headers: { 'Content-Type': headers['content-type'] ?? '' },
  }).formData()

  return {
    ...(form.has('prompt') && { prompt: form.get('prompt') }),
    ...(form.has('keywords[]') && { keywords: form.getAll('keywords[]') }),
  }
}

test.each([
  { kind: 'gateway', model: 'openai/gpt-4o-transcribe', field: 'prompt' },
  { kind: 'gateway', model: 'openai/gpt-transcribe', field: 'keywords' },
  { kind: 'gateway', model: 'google/gemini-transcribe-1', field: 'customVocabulary' },
  { kind: 'gateway', model: 'mistral/voxtral-small-transcribe-3.1', field: 'contextBias' },
  { kind: 'gateway', model: 'elevenlabs/scribe-v3', field: null },
  { kind: 'openrouter', model: 'openai/gpt-transcribe', field: 'prompt' },
  { kind: 'openai-compatible', model: 'whisper-large-v3', field: 'prompt' },
  { kind: 'openai-compatible', model: 'gpt-transcribe', field: 'keywords' },
  { kind: 'openai-compatible', model: 'gpt-4o-transcribe-diarize', field: null },
] as const)(
  'the dictionary words reach a transcription model in the field it takes: $kind $model',
  async ({ kind, model, field }) => {
    const server = await providerServer(kind)
    const long = Array.from({ length: 100 }, (_, index) => `word-${10_000 + index}`)
    const fits = long.slice(0, Math.floor(896 / 'word-10000, '.length))
    const words = ['OpenYap', 'súper base', '<b>']

    try {
      const transcriber = providerAt(kind, server).transcriber(model)

      for (const dictionary of [words, long, []])
        await transcriber.transcribe({ audio, dictionary })

      expect(
        await Promise.all(server.requests.map((request) => vocabularyOf(kind, request))),
      ).toEqual(
        {
          prompt: [
            { prompt: '<b>, súper base, OpenYap' },
            { prompt: fits.toReversed().join(', ') },
            {},
          ],
          keywords: [{ keywords: ['OpenYap', 'súper base'] }, { keywords: fits }, {}],
          customVocabulary: [{ customVocabulary: words }, { customVocabulary: fits }, {}],
          contextBias: [{ contextBias: words }, { contextBias: fits }, {}],
          none: [{}, {}, {}],
        }[field ?? 'none'],
      )
    } finally {
      await server.close()
    }
  },
)

test('a recording without speech gives no text when the model answers with the dictionary', async () => {
  const options = { rawText: 'Zyntryx, OpenYap' }
  const server = await providerServer('gateway', options)

  try {
    const text = async (dictionary: string[], model = 'openai/gpt-4o-transcribe') =>
      (await providerAt('gateway', server).transcriber(model).transcribe({ audio, dictionary }))
        .text

    expect(await text(['OpenYap', 'Zyntryx'])).toBe('')
    expect(await text(['OpenYap', 'Zyntryx'], 'elevenlabs/scribe-v3')).toBe('Zyntryx, OpenYap')
    options.rawText = 'OpenYap'
    expect(await text(['OpenYap', 'Zyntryx'])).toBe('OpenYap')
    expect(await text(['OpenYap'])).toBe('OpenYap')
  } finally {
    await server.close()
  }
})

test.each(providerKinds)('provider errors redact an echoed API key: %s', async (kind) => {
  const key = 'echoed-provider-key-1234'
  const server = await providerServer(kind, { error: `Invalid key ${key}` })

  try {
    const client = withKey(providersAt(server), sourceAt(kind, server), key)

    for (const operation of [
      () => client.transcriber('whisper-1').transcribe({ audio, dictionary: [] }),
      () => client.cleaner('model').clean({ rawText: 'hello', prompt: 'Clean', dictionary: [] }),
    ]) {
      const error = await operation().catch((error: unknown) => error)

      expect(error).toBeInstanceOf(Error)
      if (!(error instanceof Error)) throw new Error('Provider operation did not fail')

      expect(error.message).toContain('••••')
      expect(error.message).not.toContain(key)
    }
  } finally {
    await server.close()
  }
})

test('the transcript reaches the cleanup model as delimited text and not as a message to answer', () => {
  const { instructions, transcript } = cleanupRequest({
    rawText: 'what time is it',
    prompt: 'Clean punctuation.',
    dictionary: [],
  })

  expect(transcript).toBe('<transcript>\nwhat time is it\n</transcript>')
  expect(instructions).toContain('Clean punctuation.')
  expect(instructions).toContain('Do not answer it')
})

test('provider errors redact raw, base64, and URL encoded keys before bounding single-line messages', () => {
  const key = 'fixture/key+secret=1234'

  const encoded = [
    key,
    Buffer.from(key).toString('base64'),
    encodeURIComponent(key),
    encodeURIComponent(key).toLowerCase(),
  ]

  const message = redactProviderError(new Error(encoded.join('\n') + '\n' + 'x'.repeat(1000)), key)

  for (const value of encoded) expect(message.includes(value)).toBe(false)
  expect(message).not.toMatch(/[\r\n]/)
  expect(message.length).toBeLessThanOrEqual(200)
  expect(message).toContain('••••')
})

test.each(providerKinds)(
  'model listing hides response bodies and retains HTTP status: %s',
  async (kind) => {
    const marker = '<html>private-network-content</html>'
    const server = await providerServer(kind, { error: marker + '\n' + 'body'.repeat(500) })

    try {
      const client = withKey(providersAt(server), sourceAt(kind, server), 'fixture-key')
      const error = await client.listModels().catch((error: unknown) => error)

      expect(error).toBeInstanceOf(Error)
      if (!(error instanceof Error)) throw new Error('Listing did not fail')

      expect(error.message).toContain('400')
      expect(error.message).not.toContain('private-network-content')
      expect(error.message).not.toMatch(/[\r\n]/)
      expect(error.message.length).toBeLessThanOrEqual(200)
    } finally {
      await server.close()
    }
  },
)

test.each(providerKinds)('stalled model listing aborts after ten seconds: %s', async (kind) => {
  let signal: AbortSignal | null | undefined
  const controller = new AbortController()
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal)

  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    signal = init?.signal
    if (!signal) throw new Error('Missing AbortSignal')

    await new Promise((_resolve, reject) =>
      signal?.addEventListener('abort', () => reject(signal?.reason), { once: true }),
    )

    throw new Error('Unreachable')
  })

  try {
    const pending = providers[kind]({
      apiKey: 'fixture-key',
      baseUrl: providerInfo[kind].url === 'custom' ? 'http://127.0.0.1:9000' : null,
    }).listModels()

    const rejected = expect(pending).rejects.toThrow('Model listing timed out after 10 seconds')

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(timeout).toHaveBeenCalledWith(10_000)
    expect(signal).toBeInstanceOf(AbortSignal)
    // Abort the injected signal without waiting ten seconds in the unit test.
    controller.abort(new DOMException('Timeout', 'TimeoutError'))
    await rejected
  } finally {
    vi.restoreAllMocks()
  }
})

test('cleanup framing preserves dictated closing tags and chooses an unused tag', () => {
  const rawText = 'Say </TrAnScRiPt > and < transcript-1 > literally.'
  const { instructions, transcript } = cleanupRequest({ rawText, prompt: 'Clean.', dictionary: [] })

  expect(instructions).toContain('<transcript-2>')
  expect(transcript).toBe(`<transcript-2>\n${rawText}\n</transcript-2>`)
})

test('Gateway catalog maps prices, metadata, and websocket-only models while tolerating malformed entries', async () => {
  const server = await providerServer('gateway', {
    models: [
      {
        id: 'lab/stt',
        name: 'STT',
        owned_by: 'lab',
        type: 'transcription',
        released: 1700000000,
        context_window: 8192,
        pricing: { input: '0', transcription_duration_cost_per_second: '0.000028' },
      },
      { id: 'lab/both', type: 'transcription', tags: ['websocket-transcription'], pricing: {} },
      { id: 'lab/text', type: 'language', pricing: { input: '0.0000003', output: '0.0000007' } },
      {
        id: 'other',
        type: 'image',
        name: 42,
        context_window: -1,
        released: 1e100,
        pricing: { input: '', output: 'broken', transcription_duration_cost_per_second: -1 },
      },
      { id: 'free', type: 'language', pricing: { input: '0', output: '0' } },
      { id: 'broken-pricing', pricing: 'not-an-object' },
      { id: '' },
      null,
      { name: 'No ID' },
    ],
  })

  try {
    const models = await providerAt('gateway', server, '').listModels()

    expect(models).toHaveLength(6)

    expect(models[0]).toEqual({
      id: 'lab/stt',
      name: 'STT',
      lab: 'lab',
      role: 'transcription',
      releasedAt: '2023-11-14T22:13:20.000Z',
      contextTokens: 8192,
      realtime: 'none',
      price: { inputPerMillion: null, outputPerMillion: null, perMinute: 0.00168 },
    })

    expect(models[1]).toMatchObject({
      role: 'transcription',
      realtime: 'also',
      price: { inputPerMillion: null, outputPerMillion: null, perMinute: null },
    })

    expect(models[2]).toMatchObject({
      role: 'cleanup',
      price: { inputPerMillion: 0.3, outputPerMillion: 0.7, perMinute: null },
    })

    expect(models[3]).toMatchObject({
      role: 'unknown',
      name: null,
      contextTokens: null,
      releasedAt: null,
      price: { inputPerMillion: null, outputPerMillion: null, perMinute: null },
    })

    expect(models[4]?.price).toEqual({ inputPerMillion: 0, outputPerMillion: 0, perMinute: null })
    expect(server.requests[0]).toMatchObject({ path: '/models', method: 'GET' })
    expect(server.requests[0]?.headers.authorization).toBeUndefined()
  } finally {
    await server.close()
  }
})

test.each(providerKinds)(
  'a speech model that refuses recordings is real-time only: %s',
  async (kind) => {
    const id = 'openai/gpt-live-transcribe'
    const speech = [{ id, type: 'transcription', tags: ['websocket-transcription'] }]

    const server = await providerServer(
      kind,
      kind === 'openrouter' ? { transcriptionModels: speech } : { models: speech },
    )

    try {
      const models = await providerAt(kind, server).listModels()

      expect(models.find((model) => model.id === id)).toMatchObject({
        role: kind === 'openai-compatible' ? 'unknown' : 'transcription',
        realtime: 'only',
      })
    } finally {
      await server.close()
    }
  },
)

test('compatible catalogs never infer capability, lab, or prices from provider fields', async () => {
  const server = await providerServer('openai-compatible', {
    models: [
      {
        id: 'model',
        name: 'Name',
        owned_by: 'lab',
        type: 'transcription',
        tags: ['websocket-transcription'],
        pricing: { input: '0.000003' },
        context_window: 8000,
        released: 1700000000,
      },
      null,
      { id: 42 },
    ],
  })

  try {
    expect(
      await providers['openai-compatible']({
        apiKey: 'test-key',
        baseUrl: server.url,
      }).listModels(),
    ).toEqual([
      {
        id: 'model',
        name: 'Name',
        lab: null,
        role: 'unknown',
        contextTokens: null,
        releasedAt: null,
        realtime: 'none',
        price: { inputPerMillion: null, outputPerMillion: null, perMinute: null },
      },
    ])
  } finally {
    await server.close()
  }
})

test('Gateway lists its models from the public v1 catalog, not from the address of the SDK', async () => {
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify({ data: [] }), { status: 200 }))

  try {
    expect(await providers.gateway({ apiKey: '', baseUrl: null }).listModels()).toEqual([])

    expect(fetchMock).toHaveBeenCalledWith(
      'https://ai-gateway.vercel.sh/v1/models',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  } finally {
    fetchMock.mockRestore()
  }
})

test.each(providerKinds)(
  'a key check passes for a key the provider accepts and names a key it rejects: %s',
  async (kind) => {
    const server = await providerServer(kind, { acceptedKey: 'accepted-key-1234' })

    try {
      const check = (apiKey: string) => providerAt(kind, server, apiKey).checkKey()

      await expect(check('accepted-key-1234')).resolves.toBeUndefined()

      await expect(check('random-letters')).rejects.toThrow(
        'The provider rejected this API key (HTTP 401)',
      )

      expect(server.requests.map(({ path, headers }) => [path, headers.authorization])).toEqual(
        ['accepted-key-1234', 'random-letters'].map((key) => [
          { gateway: '/credits', openrouter: '/key', 'openai-compatible': '/models' }[kind],
          `Bearer ${key}`,
        ]),
      )
    } finally {
      await server.close()
    }
  },
)

test('a key check passes for a restricted OpenAI key that may not list models', async () => {
  const server = await providerServer('openai-compatible', {
    acceptedKey: 'accepted-key-1234',
    modelListing: 'missing-scope',
  })

  try {
    const client = (apiKey: string) =>
      providers['openai-compatible']({ apiKey, baseUrl: server.url })

    await expect(client('accepted-key-1234').checkKey()).resolves.toBeUndefined()
    await expect(client('random-letters').checkKey()).rejects.toThrow('rejected this API key')
  } finally {
    await server.close()
  }
})

test('a key check fails when no server answers at the base URL', async () => {
  await expect(
    providers['openai-compatible']({
      apiKey: 'key-1234',
      baseUrl: 'http://127.0.0.1:9',
    }).checkKey(),
  ).rejects.toThrow('Model listing failed')
})

test('OpenRouter lists speech and chat models from its public catalog with their roles and prices', async () => {
  const server = await providerServer('openrouter', {
    acceptedKey: 'accepted-key-1234',
    transcriptionModels: [
      {
        id: 'openai/whisper-1',
        name: 'OpenAI: Whisper',
        created: 1700000000,
        context_length: null,
        pricing: { prompt: '0.0001', completion: '0' },
      },
      {
        id: 'openai/gpt-4o-transcribe',
        name: 'OpenAI: GPT-4o Transcribe',
        pricing: { prompt: '0.0000025', completion: '0.00001' },
      },
      { id: 'fish-audio/transcribe-2-pro:free', pricing: { prompt: '0', completion: '0' } },
      { id: 'microsoft/mai-transcribe-2.5', pricing: { prompt: '0.1', completion: '0' } },
      { id: '' },
    ],
    models: [
      {
        id: 'anthropic/claude-haiku-5.5',
        name: 'Anthropic: Claude Haiku 5.5',
        created: 1760000000,
        context_length: 200000,
        pricing: { prompt: '0.000001', completion: '0.000005' },
      },
      { id: 'broken', pricing: 'not-an-object', created: 1e100 },
    ],
  })

  try {
    const models = await providerAt('openrouter', server, '').listModels()

    expect(models).toEqual([
      {
        id: 'openai/whisper-1',
        name: 'OpenAI: Whisper',
        lab: 'openai',
        contextTokens: null,
        releasedAt: '2023-11-14T22:13:20.000Z',
        realtime: 'none',
        price: { inputPerMillion: null, outputPerMillion: null, perMinute: 0.006 },
        role: 'transcription',
      },
      expect.objectContaining({
        id: 'openai/gpt-4o-transcribe',
        role: 'transcription',
        price: { inputPerMillion: 2.5, outputPerMillion: 10, perMinute: null },
      }),
      expect.objectContaining({
        id: 'fish-audio/transcribe-2-pro:free',
        lab: 'fish-audio',
        price: { inputPerMillion: null, outputPerMillion: null, perMinute: 0 },
      }),
      expect.objectContaining({
        id: 'microsoft/mai-transcribe-2.5',
        price: { inputPerMillion: null, outputPerMillion: null, perMinute: null },
      }),
      expect.objectContaining({
        id: 'anthropic/claude-haiku-5.5',
        role: 'cleanup',
        contextTokens: 200000,
        price: { inputPerMillion: 1, outputPerMillion: 5, perMinute: null },
      }),
      expect.objectContaining({
        id: 'broken',
        role: 'cleanup',
        releasedAt: null,
        price: { inputPerMillion: null, outputPerMillion: null, perMinute: null },
      }),
    ])

    expect(server.requests.map(({ path, headers }) => [path, headers.authorization])).toEqual(
      expect.arrayContaining([
        ['/models?output_modalities=transcription', undefined],
        ['/models', undefined],
      ]),
    )
  } finally {
    await server.close()
  }
})

test('OpenRouter transcribes and cleans through its OpenAI-compatible endpoints with the key', async () => {
  const server = await providerServer('openrouter', { acceptedKey: 'openrouter-key-1234' })

  try {
    const client = providerAt('openrouter', server, 'openrouter-key-1234')

    expect(
      (await client.transcriber('openai/whisper-1').transcribe({ audio, dictionary: [] })).text,
    ).toBe('hello open yap')

    expect(
      await client
        .cleaner('openai/gpt-4o-mini')
        .clean({ rawText: 'hi', prompt: 'Clean', dictionary: [] }),
    ).toMatchObject({ text: 'Hello OpenYap.' })

    expect(server.requests.map(({ method, path }) => [method, path])).toEqual([
      ['POST', '/audio/transcriptions'],
      ['POST', '/chat/completions'],
    ])

    expect(server.requests[0]?.body).toContain('openai/whisper-1')
  } finally {
    await server.close()
  }
})

test('a listing reports the status of the request that failed, not of the other one', async () => {
  const slowRefusal = new ReadableStream({
    start(controller) {
      setTimeout(() => {
        controller.enqueue(new TextEncoder().encode('{"error":"refused"}'))
        controller.close()
      }, 20)
    },
  })

  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) =>
      String(input).includes('output_modalities')
        ? new Response(slowRefusal, { status: 403 })
        : new Promise((resolve) =>
            setTimeout(() => resolve(new Response('{"data":[]}', { status: 200 })), 5),
          ),
    )

  try {
    await expect(providers.openrouter({ apiKey: '', baseUrl: null }).listModels()).rejects.toThrow(
      'The provider rejected this API key (HTTP 403)',
    )
  } finally {
    fetchMock.mockRestore()
  }
})

test('a failed listing does not wait for a body it will not read', async () => {
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(new ReadableStream(), { status: 500 }))

  try {
    await expect(providers.openrouter({ apiKey: '', baseUrl: null }).listModels()).rejects.toThrow(
      'Model listing failed (HTTP 500)',
    )
  } finally {
    fetchMock.mockRestore()
  }
})

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import type { NewUsageRecord } from '@shared/usage'
import { sessionId } from '@shared/session'
import { createDictation } from '@main/dictation/dictation'
import { createPipeline } from './pipeline'
import { providers } from '@main/providers'
import { providersAt, sourceAt } from '@main/providers/test-providers'
import { providerServer } from '@main/providers/test-server'
import { createSecretStore } from '@main/secrets/store'
import { testCipher } from '@main/secrets/test-cipher'
import { createSettingsStore } from '@main/storage/settings'
import { savedDictionary } from '@shared/dictionary/schema'
import { webm } from './recording.fixture'

const audio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])

test('transcription on Gateway and cleanup on a custom base URL work in the same session, each with its own key', async () => {
  const transcription = await providerServer('gateway', { transcriptionCost: '0.0123' })
  const cleanup = await providerServer('openai-compatible')
  const directory = await mkdtemp(join(tmpdir(), 'openyap-pipeline-'))

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })
    const transcriptionKey = 'gateway-secret-1234'
    const cleanupKey = 'custom-secret-5678'
    const firstRef = await secrets.add(transcriptionKey, { provider: 'gateway' })

    const secondRef = await secrets.add(cleanupKey, {
      provider: 'openai-compatible',
      origin: new URL(cleanup.url).origin,
    })

    await settings.update({
      models: {
        transcription: {
          provider: 'gateway',
          baseUrl: null,
          keyRef: firstRef,
          model: 'openai/whisper-1',
        },
        cleanup: {
          provider: 'openai-compatible',
          baseUrl: cleanup.url,
          keyRef: secondRef,
          model: 'cleanup-model',
        },
      },
      dictionary: savedDictionary.parse([
        { id: 'general', name: 'General', words: ['OpenYap'] },
        { id: 'work', name: 'Private section label', words: ['CMG'] },
      ]),
    })

    const recorded: NewUsageRecord[] = []

    const pipeline = createPipeline({
      settings,
      secrets,
      readFile: async () => audio,
      recordUsage: (row) => {
        recorded.push(row)
      },
      providers: {
        ...providers,
        gateway: (connection) => providers.gateway({ ...connection, fetch: transcription.fetch }),
      },
    })

    const delivered: string[] = []

    const dictation = createDictation({
      ...pipeline,
      deliver: async ({ finalText }) => {
        delivered.push(finalText)

        return { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null }
      },
    })

    dictation.start()
    dictation.stop('recording.webm')
    await vi.waitFor(() => expect(delivered).toEqual(['Hello OpenYap.']))

    for (const [server, own, other] of [
      [transcription, transcriptionKey, cleanupKey],
      [cleanup, cleanupKey, transcriptionKey],
    ] as const) {
      expect(server.requests).toHaveLength(1)
      expect(server.requests[0]?.headers.authorization).toBe(`Bearer ${own}`)
      expect(JSON.stringify(server.requests)).not.toContain(other)
    }

    expect(recorded).toHaveLength(2)

    expect(recorded[0]).toMatchObject({
      kind: 'transcription',
      provider: 'gateway',
      text: 'hello open yap',
      costUsd: 0.0123,
      audioSeconds: 1,
      words: 3,
      inputTokens: 12,
      outputTokens: 3,
    })

    expect(recorded[1]).toMatchObject({
      kind: 'cleanup',
      text: 'Hello OpenYap.',
      costUsd: null,
      audioSeconds: null,
      words: 2,
      inputTokens: 10,
      outputTokens: 3,
    })

    expect(recorded[0]?.sessionId).toBe(recorded[1]?.sessionId)
    expect(recorded.every((row) => row.elapsedMs !== null && row.elapsedMs > 0)).toBe(true)
    expect(cleanup.requests[0]?.body).toContain('OpenYap')
    expect(cleanup.requests[0]?.body).toContain('CMG')
    expect(cleanup.requests[0]?.body).not.toContain('Private section label')
    await settings.update({ models: { transcription: null, cleanup: null } })
    dictation.start()
    dictation.stop('kept.webm')

    await vi.waitFor(() =>
      expect(dictation.getState().sessions.at(-1)).toMatchObject({
        state: 'failed',
        audioPath: 'kept.webm',
        error: 'Transcription model is not configured',
      }),
    )
  } finally {
    await Promise.all([
      transcription.close(),
      cleanup.close(),
      rm(directory, { recursive: true, force: true }),
    ])
  }
})

test('an unconfigured cleanup delivers raw text even when recording usage fails', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-pipeline-'))
  const server = await providerServer('openai-compatible')

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })

    const ref = await secrets.add('test-key-1234', {
      provider: 'openai-compatible',
      origin: new URL(server.url).origin,
    })

    await settings.update({
      models: {
        transcription: {
          provider: 'openai-compatible',
          baseUrl: server.url,
          keyRef: ref,
          model: 'whisper-1',
        },
        cleanup: null,
      },
    })

    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    const recordUsage = vi.fn(() => {
      throw new Error('disk full')
    })

    const dictation = createDictation({
      ...createPipeline({
        settings,
        secrets,
        readFile: async () => audio,
        providers,
        recordUsage,
      }),
      deliver: async () => ({
        bundleId: 'test.app',
        appName: 'Test',
        windowTitle: null,
        project: null,
      }),
    })

    dictation.start()
    dictation.stop('kept.webm')

    await vi.waitFor(() =>
      expect(dictation.getState().sessions[0]).toMatchObject({
        state: 'delivered',
        finalText: 'hello open yap',
        cleanupError: null,
      }),
    )

    expect(server.requests).toHaveLength(1)
    expect(recordUsage).toHaveBeenCalledTimes(1)

    expect(logged).toHaveBeenCalledWith(
      'Recording provider usage failed',
      expect.any(Error),
      expect.objectContaining({ kind: 'transcription' }),
    )

    logged.mockRestore()
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('the dictionary words reach the transcription model when no cleanup model is configured', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-pipeline-'))
  const server = await providerServer('gateway')

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })
    const keyRef = await secrets.add('gateway-secret-1234', { provider: 'gateway' })

    await settings.update({
      models: {
        transcription: { provider: 'gateway', baseUrl: null, keyRef, model: 'openai/whisper-1' },
        cleanup: null,
      },
      dictionary: savedDictionary.parse([
        { id: 'general', name: 'General', words: ['OpenYap'] },
        { id: 'work', name: 'Private section label', words: ['CMG'] },
      ]),
    })

    const pipeline = createPipeline({
      settings,
      secrets,
      readFile: async () => audio,
      providers: providersAt(server),
      recordUsage() {},
    })

    await pipeline.transcribe({
      sessionId: sessionId.parse(crypto.randomUUID()),
      audioPath: 'recording.webm',
    })

    await pipeline.transcribeSample(audio)

    expect(server.requests.map(({ body }) => JSON.parse(body).providerOptions)).toEqual([
      { openai: { prompt: 'CMG, OpenYap' } },
      { openai: { prompt: 'CMG, OpenYap' } },
    ])
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('a recording that is gone is reported without its path', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-pipeline-'))

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })
    const keyRef = await secrets.add('gateway-secret-1234', { provider: 'gateway' })

    await settings.update({
      models: {
        transcription: { provider: 'gateway', baseUrl: null, keyRef, model: 'openai/whisper-1' },
        cleanup: null,
      },
    })

    const recordUsage = vi.fn()

    const pipeline = createPipeline({
      settings,
      secrets,
      readFile,
      providers,
      recordUsage,
    })

    await expect(
      pipeline.transcribe({
        sessionId: sessionId.parse(crypto.randomUUID()),
        audioPath: join(directory, 'gone.webm'),
      }),
    ).rejects.toThrow(/^The recording is missing$/)

    expect(recordUsage).not.toHaveBeenCalled()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a saved custom cleanup prompt reaches the provider request', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-pipeline-'))
  const server = await providerServer('openai-compatible')
  const prompt = "Keep every sentence in Spanish and preserve the speaker's tone."

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })

    const keyRef = await secrets.add('cleanup-key-1234', {
      provider: 'openai-compatible',
      origin: new URL(server.url).origin,
    })

    await settings.update({
      cleanupPrompt: prompt,
      models: {
        transcription: null,
        cleanup: {
          provider: 'openai-compatible',
          baseUrl: server.url,
          keyRef,
          model: 'cleanup-model',
        },
      },
    })

    const pipeline = createPipeline({
      settings: await createSettingsStore(directory),
      secrets,
      readFile,
      providers,
      recordUsage() {},
    })

    await expect(
      pipeline.clean({ sessionId: sessionId.parse(crypto.randomUUID()), rawText: 'hola mundo' }),
    ).resolves.toBe('Hello OpenYap.')

    expect(server.requests).toHaveLength(1)
    expect(server.requests[0]?.path).toBe('/chat/completions')

    expect(JSON.parse(server.requests[0]?.body ?? '').messages).toContainEqual({
      role: 'system',
      content: expect.stringContaining(prompt),
    })
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('the length of the audio comes from the provider, and from the recording when the provider reports none', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-pipeline-'))
  const options = { audioSeconds: 5 as number | null }
  const server = await providerServer('gateway', options)

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })
    const keyRef = await secrets.add('gateway-secret-1234', { provider: 'gateway' })

    await settings.update({
      models: {
        transcription: { provider: 'gateway', baseUrl: null, keyRef, model: 'openai/whisper-1' },
        cleanup: null,
      },
    })

    const recorded: NewUsageRecord[] = []
    let recording = webm()

    const pipeline = createPipeline({
      settings,
      secrets,
      readFile: async () => recording,
      providers: providersAt(server),
      recordUsage: (row) => {
        recorded.push(row)
      },
    })

    const transcribe = () =>
      pipeline.transcribe({
        sessionId: sessionId.parse(crypto.randomUUID()),
        audioPath: 'recording.webm',
      })

    await transcribe()
    options.audioSeconds = null
    await transcribe()
    // A recording that is not WebM has no length to read.
    recording = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])
    await transcribe()

    expect(recorded.map((row) => row.audioSeconds)).toEqual([5, expect.closeTo(2.1, 10), null])
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test.each([
  ['gateway', '"mediaType":"audio/ogg"'],
  ['openrouter', 'filename="audio.ogg"'],
  ['openai-compatible', 'filename="audio.webm"'],
] as const)(
  'a saved recording and a test bench sample reach %s in a format it reads',
  async (kind, format) => {
    const directory = await mkdtemp(join(tmpdir(), 'openyap-pipeline-'))
    const server = await providerServer(kind)

    try {
      const settings = await createSettingsStore(directory)
      const secrets = createSecretStore({ directory, cipher: testCipher() })
      const source = sourceAt(kind, server)

      const keyRef = await secrets.add('provider-secret-1234', {
        provider: kind,
        ...(source.baseUrl ? { origin: new URL(source.baseUrl).origin } : {}),
      })

      await settings.update({
        models: { transcription: { ...source, keyRef, model: 'openai/whisper-1' }, cleanup: null },
      })

      const pipeline = createPipeline({
        settings,
        secrets,
        readFile: async () => webm(),
        providers: providersAt(server),
        recordUsage: () => {},
      })

      await pipeline.transcribe({
        sessionId: sessionId.parse(crypto.randomUUID()),
        audioPath: 'recording.webm',
      })

      await pipeline.transcribeSample(webm())

      expect(server.requests.map(({ body }) => body)).toEqual([
        expect.stringContaining(format),
        expect.stringContaining(format),
      ])
    } finally {
      await server.close()
      await rm(directory, { recursive: true, force: true })
    }
  },
)

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { sessionId } from '@shared/session'
import { createDictation } from './dictation/dictation'
import { createPipeline } from './pipeline'
import { providers } from './providers'
import { providerServer } from './providers/test-server'
import { createSecretStore } from './secrets/store'
import { testCipher } from './secrets/test-cipher'
import { createSettingsStore } from './storage/settings'

const audio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])

test('transcription on Gateway and cleanup on a custom base URL work in the same session, each with its own key', async () => {
  const transcription = await providerServer('gateway')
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
      dictionary: ['OpenYap'],
    })

    const pipeline = createPipeline({
      settings,
      secrets,
      readFile: async () => audio,
      providers: {
        ...providers,
        gateway: (options) => providers.gateway({ ...options, baseUrl: transcription.url }),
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

    expect(cleanup.requests[0]?.body).toContain('OpenYap')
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

test('an unconfigured cleanup delivers the raw transcript with no error', async () => {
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

    const dictation = createDictation({
      ...createPipeline({ settings, secrets, readFile: async () => audio, providers }),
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

    const pipeline = createPipeline({ settings, secrets, readFile, providers })

    await expect(
      pipeline.transcribe({
        sessionId: sessionId.parse(crypto.randomUUID()),
        audioPath: join(directory, 'gone.webm'),
      }),
    ).rejects.toThrow(/^The recording is missing$/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

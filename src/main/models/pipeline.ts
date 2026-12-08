import { dictionaryWords } from '@shared/settings'
import { countWords } from '@shared/words'
import type { NewUsageRecord } from '@shared/usage'
import type { SessionId } from '@shared/session'
import type { Provider, Transcription } from '@main/providers/provider'
import type { ModelRole } from '@shared/settings'
import type { Cleaner, Transcriber } from '@main/dictation/dictation'
import type { Providers } from '@main/providers'
import { connect } from '@main/providers/connect'
import type { SecretStore } from '@main/secrets/store'
import type { SettingsStore } from '@main/storage/settings'
import { recordingSeconds } from './recording-seconds'

export function createPipeline({
  settings,
  secrets,
  readFile,
  providers,
  recordUsage,
}: {
  settings: SettingsStore
  secrets: SecretStore
  readFile(path: string): Promise<Uint8Array>
  providers: Providers
  recordUsage(record: NewUsageRecord): void | Promise<void>
}): { transcribe: Transcriber; clean: Cleaner } {
  async function run(
    role: ModelRole,
    sessionId: SessionId,
    operation: (provider: Provider, model: string) => Promise<Transcription>,
  ): Promise<string> {
    const config = settings.get().models[role]

    if (!config)
      throw new Error(
        role === 'transcription'
          ? 'Transcription model is not configured'
          : 'Cleanup model is not configured',
      )

    const provider = await connect({ providers, secrets }, config)
    const createdAt = new Date().toISOString()
    const started = performance.now()
    const result = await operation(provider, config.model)
    const elapsedMs = performance.now() - started

    try {
      const { text, ...facts } = result
      const words = countWords(text)

      await recordUsage({
        sessionId,
        kind: role,
        createdAt,
        provider: config.provider,
        model: config.model,
        text,
        elapsedMs,
        ...facts,
        words,
      })
    } catch (error) {
      console.error('Recording provider usage failed', { sessionId, kind: role, error })
    }

    return result.text
  }

  async function readRecording(path: string): Promise<Uint8Array> {
    try {
      return await readFile(path)
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        throw new Error('The recording is missing')

      throw error
    }
  }

  return {
    transcribe: async ({ sessionId, audioPath }) => {
      const audio = await readRecording(audioPath)

      return run('transcription', sessionId, async (provider, model) => {
        const result = await provider.transcriber(model).transcribe(audio)

        return { ...result, audioSeconds: result.audioSeconds ?? recordingSeconds(audio) }
      })
    },
    clean: ({ sessionId, rawText }) => {
      const { cleanupPrompt: prompt, dictionary, models } = settings.get()

      if (!models.cleanup) return Promise.resolve(rawText)

      return run('cleanup', sessionId, async (provider, model) => ({
        ...(await provider
          .cleaner(model)
          .clean({ rawText, prompt, dictionary: dictionaryWords(dictionary) })),
        audioSeconds: null,
      }))
    },
  }
}

import { Dictionary } from '@shared/dictionary/dictionary'
import { countWords } from '@shared/lib/words'
import type { NewUsageRecord } from '@shared/usage'
import type { SessionId } from '@shared/session'
import type { Cleanup, Provider, Transcription } from '@main/providers/provider'
import type { ModelConfig, ModelRole } from '@shared/models'
import { providerInfo } from '@shared/providers'
import type { Cleaner, Transcriber } from '@main/dictation/dictation'
import type { Providers } from '@main/providers'
import { connect } from '@main/providers/connect'
import type { SecretStore } from '@main/secrets/store'
import type { SettingsStore } from '@main/storage/settings'
import { modelErrors } from './errors'
import { toOgg } from './ogg'
import { recordingSeconds } from './recording-seconds'
import { log } from '@main/app/log'

export type Pipeline = {
  transcribe: Transcriber
  clean: Cleaner
  /** The test bench cleans a text with an unsaved prompt. It records no usage. */
  cleanSample(input: { text: string; prompt: string }): Promise<Cleanup & { elapsedMs: number }>
  /** The test bench transcribes audio from the app window. It records no usage. */
  transcribeSample(audio: Uint8Array): Promise<Transcription>
}

// Some hosted models refuse WebM. A server of the user's own may refuse Ogg, so it gets the recording as it is.
const audioFor = ({ provider }: ModelConfig, audio: Uint8Array): Uint8Array =>
  providerInfo[provider].url === 'custom' ? audio : toOgg(audio)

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
}): Pipeline {
  async function saved(role: ModelRole): Promise<{ config: ModelConfig; provider: Provider }> {
    const config = settings.get().models[role]

    if (!config) throw modelErrors.notConfigured(role)

    return { config, provider: await connect({ providers, secrets }, config) }
  }

  async function run(
    role: ModelRole,
    sessionId: SessionId,
    operation: (provider: Provider, config: ModelConfig) => Promise<Transcription>,
  ): Promise<string> {
    const { config, provider } = await saved(role)
    const createdAt = new Date().toISOString()
    const started = performance.now()
    const result = await operation(provider, config)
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
      log.error('Recording provider usage failed', error, { sessionId, kind: role })
    }

    return result.text
  }

  async function readRecording(path: string): Promise<Uint8Array> {
    try {
      return await readFile(path)
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        throw modelErrors.recordingMissing()

      throw error
    }
  }

  return {
    transcribe: async (recording) => {
      const { sessionId } = recording
      const { dictionary } = settings.get()

      const audio =
        recording.audioPath === null ? recording.audio : await readRecording(recording.audioPath)

      return run('transcription', sessionId, async (provider, config) => {
        const result = await provider.transcriber(config.model).transcribe({
          audio: audioFor(config, audio),
          dictionary: Dictionary.of(dictionary).words,
        })

        return { ...result, audioSeconds: result.audioSeconds ?? recordingSeconds(audio) }
      })
    },
    clean: ({ sessionId, rawText }) => {
      const { cleanupPrompt: prompt, dictionary, models } = settings.get()

      if (!models.cleanup) return Promise.resolve(rawText)

      return run('cleanup', sessionId, async (provider, { model }) => ({
        ...(await provider
          .cleaner(model)
          .clean({ rawText, prompt, dictionary: Dictionary.of(dictionary).words })),
        audioSeconds: null,
      }))
    },
    async cleanSample({ text, prompt }) {
      const { dictionary } = settings.get()
      const { config, provider } = await saved('cleanup')
      const started = performance.now()

      const result = await provider
        .cleaner(config.model)
        .clean({ rawText: text, prompt, dictionary: Dictionary.of(dictionary).words })

      return { ...result, elapsedMs: performance.now() - started }
    },
    async transcribeSample(audio) {
      const { dictionary } = settings.get()
      const { config, provider } = await saved('transcription')

      return provider
        .transcriber(config.model)
        .transcribe({ audio: audioFor(config, audio), dictionary: Dictionary.of(dictionary).words })
    },
  }
}

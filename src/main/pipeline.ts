import type { ModelRole } from '@shared/settings'
import type { Cleaner, Transcriber } from './dictation/dictation'
import type { Providers, ProviderClient } from './providers'
import { withProviderKey } from './providers/errors'
import { clean, transcribe } from './providers/operations'
import type { SecretStore } from './secrets/store'
import type { SettingsStore } from './storage/settings'

export function createPipeline({
  settings,
  secrets,
  readFile,
  providers,
}: {
  settings: SettingsStore
  secrets: SecretStore
  readFile(path: string): Promise<Uint8Array>
  providers: Providers
}): { transcribe: Transcriber; clean: Cleaner } {
  async function run<T>(
    role: ModelRole,
    operation: (client: ProviderClient, model: string) => Promise<T>,
  ): Promise<T> {
    const config = settings.get().models[role]

    if (!config)
      throw new Error(
        role === 'transcription'
          ? 'Transcription model is not configured'
          : 'Cleanup model is not configured',
      )

    const apiKey = await secrets.read(config.keyRef, config)

    return withProviderKey(apiKey, () =>
      operation(providers[config.provider]({ apiKey, baseUrl: config.baseUrl }), config.model),
    )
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
    transcribe: ({ audioPath }) =>
      run('transcription', async (client, model) =>
        transcribe(client, model, await readRecording(audioPath)),
      ),
    clean: ({ rawText }) => {
      const { cleanupPrompt: prompt, dictionary, models } = settings.get()

      if (!models.cleanup) return Promise.resolve(rawText)

      return run('cleanup', (client, model) =>
        clean(client, model, { rawText, prompt, dictionary }),
      )
    },
  }
}

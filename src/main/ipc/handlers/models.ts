import { dictionaryWords, isHosted, providerNames } from '@shared/settings'
import { bindingFor, keyMatches } from '@shared/key-binding'
import type { KeyRef, Settings } from '@shared/settings'
import type { Providers } from '@main/providers'
import { clean, transcribe } from '@main/providers/operations'
import { withProviderKey } from '@main/providers/errors'
import type { SecretStore } from '@main/secrets/store'
import type { SettingsStore } from '@main/storage/settings'
import type { AppHandlers } from '@main/ipc/app-handlers'
import type { createSettingsView } from './settings-view'

export function createModelsHandlers({
  settings,
  secrets,
  providers,
  settingsView: { view, mutate, settled },
}: {
  settings: SettingsStore
  secrets: SecretStore
  providers: Providers
  settingsView: Pick<ReturnType<typeof createSettingsView>, 'view' | 'mutate' | 'settled'>
}): Pick<
  AppHandlers,
  | 'checkKey'
  | 'addKey'
  | 'renameKey'
  | 'replaceKey'
  | 'deleteKey'
  | 'restoreKey'
  | 'saveModelConfig'
  | 'testCleanup'
  | 'transcribeSample'
  | 'listModels'
> {
  type Models = Settings['models']
  const deleted = new Map<KeyRef, { before: Models; after: Models }>()
  const roles = ['transcription', 'cleanup'] as const

  const sameConfig = (left: Models['cleanup'], right: Models['cleanup']): boolean =>
    left === null
      ? right === null
      : right !== null &&
        left.provider === right.provider &&
        left.baseUrl === right.baseUrl &&
        left.keyRef === right.keyRef &&
        left.model === right.model

  return {
    async checkKey({ key, provider, baseUrl }) {
      await withProviderKey(key, () => providers[provider]({ apiKey: key, baseUrl }).checkKey())
    },
    addKey({ name, key, provider, baseUrl }) {
      return mutate(async () => {
        const ref = await secrets.add(key, bindingFor({ provider, baseUrl }), { name, baseUrl })
        const entry = (await secrets.list()).find((entry) => entry.ref === ref)

        if (!entry) throw new Error('Stored key is missing')

        return entry
      })
    },
    renameKey({ ref, name }) {
      return mutate(async () => {
        await secrets.rename(ref, name)

        return view()
      })
    },
    replaceKey({ ref, key }) {
      return mutate(async () => {
        await secrets.replace(ref, key)

        return view()
      })
    },
    deleteKey({ ref, replacement }) {
      return mutate(async () => {
        const keys = await secrets.list()

        if (!keys.some((key) => key.ref === ref)) throw new Error('Stored key is missing')
        if (replacement === ref) throw new Error('Choose another key')

        const key = keys.find((key) => key.ref === replacement)

        if (replacement && !key) throw new Error('Stored key is missing')

        const before = settings.get().models
        const after = { ...before }

        for (const role of roles) {
          const config = before[role]

          if (config?.keyRef !== ref) continue
          if (key) {
            if (!keyMatches(key.binding, config))
              throw new Error('Replacement key does not match this provider')

            await secrets.read(key.ref, config)
            after[role] = { ...config, keyRef: key.ref }
          } else after[role] = null
        }

        // Persist role changes first. A crash can leave an unused key, never a missing referenced key.
        await settings.update({ models: after })
        await secrets.delete(ref)
        deleted.set(ref, { before, after })

        return view()
      })
    },
    restoreKey({ ref }) {
      return mutate(async () => {
        const snapshot = deleted.get(ref)

        if (!snapshot) throw new Error('This key cannot be restored')

        await secrets.restore(ref)

        await settings.update((current) => {
          const models = { ...current.models }

          for (const role of roles)
            if (
              snapshot.before[role]?.keyRef === ref &&
              sameConfig(models[role], snapshot.after[role])
            )
              models[role] = snapshot.before[role]

          return { models }
        })

        deleted.delete(ref)

        return view()
      })
    },
    saveModelConfig({ role, config }) {
      return mutate(async () => {
        if (config) {
          if (isHosted(config.provider) && config.baseUrl !== null)
            throw new Error(`${providerNames[config.provider]} does not accept a base URL`)

          await secrets.read(config.keyRef, config)
        }

        await settings.update((current) => ({ models: { ...current.models, [role]: config } }))

        return view()
      })
    },
    async testCleanup({ text, prompt }) {
      const { models, dictionary } = await settled()
      const config = models.cleanup

      if (!config) throw new Error('Cleanup model is not configured')

      const apiKey = await secrets.read(config.keyRef, config)
      const started = performance.now()

      const {
        text: result,
        inputTokens,
        outputTokens,
        costUsd,
      } = await withProviderKey(apiKey, () =>
        clean(providers[config.provider]({ apiKey, baseUrl: config.baseUrl }), config.model, {
          rawText: text,
          prompt,
          dictionary: dictionaryWords(dictionary),
        }),
      )

      return {
        text: result,
        elapsedMs: performance.now() - started,
        inputTokens,
        outputTokens,
        costUsd,
      }
    },
    async transcribeSample({ audio }) {
      const config = (await settled()).models.transcription

      if (!config) throw new Error('Transcription model is not configured')

      const apiKey = await secrets.read(config.keyRef, config)

      const { text } = await withProviderKey(apiKey, () =>
        transcribe(
          providers[config.provider]({ apiKey, baseUrl: config.baseUrl }),
          config.model,
          audio,
        ),
      )

      return { text }
    },
    async listModels({ provider, baseUrl, keyRef }) {
      if (isHosted(provider)) {
        if (baseUrl !== null)
          throw new Error(`${providerNames[provider]} does not accept a base URL`)

        // A hosted catalog is public, so it lists models without a key.
        return providers[provider]({ apiKey: '', baseUrl: null }).listModels()
      }

      if (!keyRef) throw new Error('Choose an API key to list models')

      const apiKey = await secrets.read(keyRef, { provider, baseUrl })

      return withProviderKey(apiKey, () => providers[provider]({ apiKey, baseUrl }).listModels())
    },
  }
}

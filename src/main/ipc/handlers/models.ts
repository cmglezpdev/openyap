import { providerInfo, urlFits } from '@shared/providers'
import { bindingFor } from '@shared/secrets/binding'
import type { Providers } from '@main/providers'
import { connect, withKey } from '@main/providers/connect'
import { urlRefused } from '@main/providers/errors'
import { modelErrors } from '@main/models/errors'
import type { Pipeline } from '@main/models/pipeline'
import type { SavedModels } from '@main/models/saved-models'
import { keyErrors } from '@main/secrets/errors'
import type { SecretStore } from '@main/secrets/store'
import type { AppHandlers } from '@main/ipc/app-handlers'
import type { createSettingsView } from './settings-view'

export function createModelsHandlers({
  secrets,
  providers,
  pipeline,
  savedModels,
  settingsView: { view, mutate, settled },
}: {
  secrets: SecretStore
  providers: Providers
  pipeline: Pick<Pipeline, 'cleanSample' | 'transcribeSample'>
  savedModels: SavedModels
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
  const change = (operation: () => Promise<void>) =>
    mutate(async () => {
      await operation()

      return view()
    })

  return {
    async checkKey({ key, provider, baseUrl }) {
      await withKey(providers, { provider, baseUrl }, key).checkKey()
    },
    addKey({ name, key, provider, baseUrl }) {
      return mutate(async () => {
        const ref = await savedModels.addKey(key, bindingFor({ provider, baseUrl }), {
          name,
          baseUrl,
        })

        const entry = (await secrets.list()).find((entry) => entry.ref === ref)

        if (!entry) throw keyErrors.missing()

        return entry
      })
    },
    renameKey: ({ ref, name }) => change(() => secrets.rename(ref, name)),
    replaceKey: ({ ref, key }) => change(() => secrets.replace(ref, key)),
    deleteKey: ({ ref, replacement }) => change(() => savedModels.deleteKey(ref, replacement)),
    restoreKey: ({ ref }) => change(() => savedModels.restoreKey(ref)),
    saveModelConfig: ({ role, config }) => change(() => savedModels.save(role, config)),
    async testCleanup(input) {
      await settled()

      return pipeline.cleanSample(input)
    },
    async transcribeSample({ audio }) {
      await settled()

      const { text } = await pipeline.transcribeSample(audio)

      return { text }
    },
    async listModels({ provider, baseUrl, keyRef }) {
      if (!urlFits({ provider, baseUrl })) throw urlRefused(provider)

      if (providerInfo[provider].publicCatalog)
        return providers[provider]({ apiKey: '', baseUrl }).listModels()

      if (!keyRef) throw modelErrors.keyNeeded()

      return (await connect({ providers, secrets }, { provider, baseUrl, keyRef })).listModels()
    },
  }
}

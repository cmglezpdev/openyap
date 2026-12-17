import { keyMatches } from '@shared/secrets/binding'
import type { KeyRef } from '@shared/secrets/schema'
import type { ModelConfig, ModelRole } from '@shared/models'
import { modelRole } from '@shared/models'
import { urlFits } from '@shared/providers'
import type { Settings } from '@shared/settings'
import { urlRefused } from '@main/providers/errors'
import { keyErrors } from '@main/secrets/errors'
import type { SecretStore } from '@main/secrets/store'
import type { SettingsStore } from '@main/storage/settings'
import { modelErrors } from './errors'

type Models = Settings['models']

const sameConfig = (left: ModelConfig | null, right: ModelConfig | null): boolean =>
  left === null
    ? right === null
    : right !== null &&
      left.provider === right.provider &&
      left.baseUrl === right.baseUrl &&
      left.keyRef === right.keyRef &&
      left.model === right.model

/** The model each role uses, kept in step with the keys that reach it. */
export function createSavedModels({
  settings,
  secrets,
}: {
  settings: SettingsStore
  secrets: SecretStore
}) {
  const deleted = new Map<KeyRef, { before: Models; after: Models }>()
  const roles = modelRole.options

  return {
    async save(role: ModelRole, config: ModelConfig | null): Promise<void> {
      if (config) {
        if (!urlFits(config)) throw urlRefused(config.provider)

        await secrets.read(config.keyRef, config)
      }

      await settings.update((current) => ({
        models: { ...current.models, [role]: config },
        ...(role === 'transcription' && config && { setupDone: true }),
      }))
    },
    /** Roles that use the key switch to `replacement`, or lose their model when it is null. */
    async deleteKey(ref: KeyRef, replacement: KeyRef | null): Promise<void> {
      const keys = await secrets.list()

      if (!keys.some((key) => key.ref === ref)) throw keyErrors.missing()
      if (replacement === ref) throw modelErrors.sameReplacement()

      const key = keys.find((key) => key.ref === replacement)

      if (replacement && !key) throw keyErrors.missing()

      const before = settings.get().models
      const after = { ...before }

      for (const role of roles) {
        const config = before[role]

        if (config?.keyRef !== ref) continue
        if (key) {
          if (!keyMatches(key.binding, config)) throw modelErrors.replacementMismatch()

          await secrets.read(key.ref, config)
          after[role] = { ...config, keyRef: key.ref }
        } else after[role] = null
      }

      // Persist role changes first. A crash can leave an unused key, never a missing referenced key.
      await settings.update({ models: after })
      await secrets.delete(ref)
      deleted.set(ref, { before, after })
    },
    /** Undoes a delete of this run: the key and the roles that still have what the delete left. */
    async restoreKey(ref: KeyRef): Promise<void> {
      const snapshot = deleted.get(ref)

      if (!snapshot) throw keyErrors.notRestorable()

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
    },
  }
}

export type SavedModels = ReturnType<typeof createSavedModels>

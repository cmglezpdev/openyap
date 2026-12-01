import { baseUrl, modelConfig } from '@shared/settings'
import type { ModelConfig } from '@shared/settings'
import type { ModelDraft } from '@shared/model-draft'

export function draftFromConfig(config: ModelConfig | null): ModelDraft {
  return config
    ? { ...config, baseUrl: config.baseUrl ?? '' }
    : { provider: 'gateway', baseUrl: '', keyRef: null, model: '' }
}

export function configFromDraft(draft: ModelDraft): ModelConfig | null {
  const result = modelConfig.safeParse({
    ...draft,
    baseUrl: draft.provider === 'gateway' ? null : draft.baseUrl.trim() || null,
  })

  return result.success ? result.data : null
}

export function changeDraftSource(current: ModelDraft, patch: Partial<ModelDraft>): ModelDraft {
  const changed =
    (patch.provider !== undefined && patch.provider !== current.provider) ||
    (patch.baseUrl !== undefined && patch.baseUrl !== current.baseUrl)

  return { ...current, ...patch, ...(changed ? { keyRef: null } : {}) }
}

export function baseUrlError(value: string): string | null {
  const result = baseUrl.safeParse(value.trim() || null)

  return result.success ? null : (result.error.issues[0]?.message ?? 'Invalid base URL')
}

import { modelConfig } from '../../../shared/settings'
import type { ModelConfig } from '../../../shared/settings'
import type { ModelDraft } from '../../../shared/model-draft'

export function draftFromConfig(config: ModelConfig | null): ModelDraft {
  return config ? { ...config, baseUrl: config.baseUrl ?? '' } : { provider: 'gateway', baseUrl: '', keyRef: null, model: '' }
}

export function configFromDraft(draft: ModelDraft): ModelConfig | null {
  const result = modelConfig.safeParse({ ...draft, baseUrl: draft.provider === 'gateway' ? null : draft.baseUrl.trim() || null })
  return result.success ? result.data : null
}

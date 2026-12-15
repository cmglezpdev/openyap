import { useMemo, useState } from 'react'
import type { SettingsView } from '@shared/app-ipc'
import type { ModelRole } from '@shared/models'
import { usePage } from '@/components/page'
import { useUsage } from '@/lib/use-usage'
import type { CatalogModel } from './catalog'
import { usageOf } from './pricing'
import { useModelList } from './use-model-list'
import { modelIn, useRole } from './use-role'

/** What a page that chooses the model of a role shows. */
export function useModelPage(kind: ModelRole, settings: SettingsView) {
  const { active, scroller } = usePage()
  const { entries } = useUsage(active)
  const role = useRole(kind, settings)
  const { list, refresh } = useModelList(role.source, active)
  const usage = useMemo(() => usageOf(kind, entries), [kind, entries])
  const [pickerOpen, onPickerOpenChange] = useState(false)
  const models = list.status === 'ready' ? list.models : []
  const id = role.pending ? null : (role.config?.model ?? null)

  return {
    role,
    list,
    usage,
    refresh,
    model: id === null ? null : modelIn(models, id, kind),
    /** The model that a dictation uses now. */
    saved: role.config && modelIn(models, role.config.model, kind),
    pickerOpen,
    onPickerOpenChange,
    choose(model: CatalogModel) {
      if (role.choose(model)) return

      scroller.current?.scrollTo({ top: 0 })
      onPickerOpenChange(true)
    },
  }
}

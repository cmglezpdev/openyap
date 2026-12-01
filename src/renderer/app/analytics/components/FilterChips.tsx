import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  AppWindow,
  AudioLines,
  CalendarDays,
  CircleDollarSign,
  Folder,
  SlidersHorizontal,
  WandSparkles,
} from 'lucide-react'
import { rangeLabel } from '@/analytics/domain/dates'
import { numberKeys, toggleFilter, withRange } from '@/analytics/domain/filters'
import type { UsageFilters } from '@/analytics/domain/filters'
import type { AnalyticsView } from '@/analytics/domain/view'
import { integer, numberFormat, numberRangeText, plural } from '@/analytics/format'
import { modelName } from '@/analytics/models'
import { Logo } from '@/components/logo'
import { Collapse } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { labOf } from '@/lib/logos'
import { useFlip } from '@/lib/motion'

type ActiveFilter = { key: string; label: string; icon: ReactNode; remove: () => void }

function activeFilters(
  filters: UsageFilters,
  names: AnalyticsView['names'],
  onChange: (filters: UsageFilters) => void,
): ActiveFilter[] {
  const chips: ActiveFilter[] = []

  if (filters.kind !== 'all')
    chips.push({
      key: 'kind',
      label: filters.kind === 'transcription' ? 'Transcription' : 'Cleanup',
      icon: filters.kind === 'transcription' ? <AudioLines /> : <WandSparkles />,
      remove: () => onChange({ ...filters, kind: 'all' }),
    })

  for (const id of filters.models)
    chips.push({
      key: `model ${id}`,
      label: modelName(id),
      icon: <Logo id={labOf(id).id} />,
      remove: () => onChange(toggleFilter(filters, 'models', id)),
    })

  for (const id of filters.apps)
    chips.push({
      key: `app ${id}`,
      label: names.app.get(id) ?? id,
      icon: <AppWindow />,
      remove: () => onChange(toggleFilter(filters, 'apps', id)),
    })

  for (const id of filters.projects)
    chips.push({
      key: `project ${id}`,
      label: names.project.get(id) ?? id,
      icon: <Folder />,
      remove: () => onChange(toggleFilter(filters, 'projects', id)),
    })

  if (filters.costAvailability !== 'all')
    chips.push({
      key: 'cost',
      label: filters.costAvailability === 'known' ? 'Cost recorded' : 'No cost recorded',
      icon: <CircleDollarSign />,
      remove: () => onChange({ ...filters, costAvailability: 'all' }),
    })

  for (const key of numberKeys) {
    const range = filters.ranges[key]

    if (range)
      chips.push({
        key: `range ${key}`,
        label: `${numberFormat[key].label} ${numberRangeText(key, range)}`,
        icon: <SlidersHorizontal />,
        remove: () => onChange(withRange(filters, key, null)),
      })
  }

  return chips
}

/** The active filters. The row takes no room without them. */
export function FilterChips({
  view,
  filters,
  zoomed,
  onChange,
  onUnzoom,
  onClear,
}: {
  view: AnalyticsView
  filters: UsageFilters
  /** A click on a bar or on a day narrowed the range. */
  zoomed: boolean
  onChange: (filters: UsageFilters) => void
  onUnzoom: () => void
  onClear: () => void
}) {
  const active = activeFilters(filters, view.names, onChange)

  if (zoomed)
    active.unshift({
      key: 'zoom',
      label: rangeLabel(view.range),
      icon: <CalendarDays />,
      remove: onUnzoom,
    })

  // The last chips stay while the row closes.
  const [last, setLast] = useState(active)

  if (
    active.length &&
    active.map(({ label }) => label).join() !== last.map(({ label }) => label).join()
  )
    setLast(active)

  const chips = active.length ? active : last
  const list = useFlip<HTMLDivElement>(chips.map((chip) => chip.key).join())
  const { rows, inRange } = view

  return (
    <Collapse open={active.length > 0}>
      <div role="group" aria-label="Active filters" className="flex items-start gap-3 pb-3">
        <div ref={list} className="relative flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <Chip
              key={chip.key}
              data-key={chip.key}
              removeLabel={`Remove ${chip.label}`}
              onRemove={chip.remove}
            >
              {chip.icon}
              {chip.label}
            </Chip>
          ))}
          {chips.length > 1 && (
            <Button variant="ghost" size="xs" data-key="clear" onClick={onClear}>
              Clear all
            </Button>
          )}
        </div>
        <span className="shrink-0 text-xs leading-6.5 text-muted-foreground tabular-nums">
          {rows.length === inRange.length
            ? plural(rows.length, 'request')
            : `${integer(rows.length)} of ${plural(inRange.length, 'request')}`}
        </span>
      </div>
    </Collapse>
  )
}

import { useMemo, useState } from 'react'
import { AppWindow, ChevronRight, Folder, ListFilterIcon, Minus } from 'lucide-react'
import {
  emptyFilters,
  filterCount,
  histogram,
  listCounts,
  niceTop,
  numberKeys,
  numberOf,
  toggleFilter,
  withRange,
} from '@/analytics/domain/filters'
import type { ListFilter, NumberKey, NumberRange, UsageFilters } from '@/analytics/domain/filters'
import { noProject, notPasted } from '@/analytics/domain/rows'
import type { UsageRow } from '@/analytics/domain/rows'
import type { AnalyticsView } from '@/analytics/domain/view'
import { integer, numberFormat, numberRangeText, plural } from '@/analytics/format'
import { modelName } from '@/analytics/models'
import { Logo } from '@/components/logo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Field, FieldLabel } from '@/components/ui/field'
import { MultiSelect } from '@/components/ui/multi-select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { labOf } from '@/lib/logos'
import { cn } from '@/lib/utils'

const binCount = 28

function RangeFilter({
  name,
  rows,
  value,
  onChange,
}: {
  name: NumberKey
  rows: UsageRow[]
  value: NumberRange | undefined
  onChange: (range: NumberRange | null) => void
}) {
  const { label, text, snap } = numberFormat[name]

  const { top, bins } = useMemo(() => {
    const values = rows.flatMap((row) => numberOf[name](row) ?? [])
    const top = niceTop(values.reduce((max, item) => Math.max(max, item), 0))

    return { top, bins: histogram(values, top, binCount) }
  }, [rows, name])

  const low = Math.min(value?.[0] ?? 0, top)
  const high = Math.min(value?.[1] ?? top, top)
  const peak = Math.max(...bins, 1)
  const step = top / 100

  const rangeOf = (next: readonly number[]): NumberRange | null => {
    const [from = 0, to = top] = next
    const open = to >= top - step / 2

    return from <= step / 2 && open ? null : [snap(from), open ? Infinity : snap(to)]
  }

  // The filter gets snapped ends, but the slider keeps where it moved. Fed the snapped ends back, a key press smaller than the snap would never advance.
  const [moved, setMoved] = useState<readonly number[]>()
  const range = value ?? null
  const kept = moved && rangeOf(moved)
  const held = moved && kept?.[0] === range?.[0] && kept?.[1] === range?.[1]

  return (
    <div>
      <div className="mb-1 flex justify-between text-xs leading-4">
        <span>{label}</span>
        <output className="text-muted-foreground tabular-nums first-letter:uppercase">
          {value ? numberRangeText(name, value) : 'Any'}
        </output>
      </div>
      <div aria-hidden="true" className="flex h-6.5 items-end gap-0.5 px-2">
        {bins.map((count, index) => (
          <i
            key={index}
            className={cn(
              'flex-1 rounded-t-[1px] transition-colors duration-160',
              !value
                ? 'bg-chart-4'
                : (index + 1) / binCount > low / top && index / binCount < high / top
                  ? 'bg-chart-3'
                  : 'bg-chart-5',
            )}
            style={{ height: count ? `${Math.max(7, (count / peak) * 100)}%` : 0 }}
          />
        ))}
      </div>
      <Slider
        className="-mt-2"
        quiet={!value}
        min={0}
        max={top}
        step={step}
        largeStep={step * 10}
        minStepsBetweenValues={1}
        value={held ? [...moved] : [low, high]}
        onValueChange={(next) => {
          const ends = Array.isArray(next) ? next : []

          setMoved(ends)
          onChange(rangeOf(ends))
        }}
        getAriaLabel={(index) => `${label}, ${index ? 'most' : 'least'}`}
        getAriaValueText={(_, amount) => text(amount)}
      />
    </div>
  )
}

function Choice<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly (readonly [value: Value, label: string])[]
  value: Value
  onChange: (value: Value) => void
}) {
  return (
    <Field>
      <FieldLabel size="sm">{label}</FieldLabel>
      <ToggleGroup
        variant="segmented"
        size="sm"
        aria-label={label}
        className="w-full"
        value={[value]}
        onValueChange={([next]) => next && onChange(next as Value)}
      >
        {options.map(([option, text]) => (
          <ToggleGroupItem key={option} value={option} className="flex-auto">
            {text}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Field>
  )
}

const lists = {
  models: { label: 'Models', all: 'All models', noun: 'model', width: 'w-80' },
  apps: { label: 'App', all: 'All apps', noun: 'app', width: 'w-65' },
  projects: { label: 'Project', all: 'All projects', noun: 'project', width: 'w-65' },
}

function ListChoice({
  name,
  view,
  filters,
  onChange,
}: {
  name: ListFilter
  view: AnalyticsView
  filters: UsageFilters
  onChange: (filters: UsageFilters) => void
}) {
  const { label, all, noun, width } = lists[name]
  const chosen = filters[name]

  const options = useMemo(
    () =>
      listCounts(view.inRange, name, chosen).map(([value, count]) => {
        const none = value === notPasted || value === noProject
        const Place = none ? Minus : name === 'apps' ? AppWindow : Folder

        return {
          value,
          label:
            name === 'models'
              ? modelName(value)
              : (view.names[name === 'apps' ? 'app' : 'project'].get(value) ?? value),
          description: name === 'models' ? value : undefined,
          hint: integer(count),
          icon:
            name === 'models' ? (
              <Logo id={labOf(value).id} />
            ) : (
              <Place aria-hidden="true" className="size-4 text-muted-foreground" />
            ),
        }
      }),
    [view, name, chosen],
  )

  return (
    <Field className="flex-1">
      <FieldLabel size="sm">{label}</FieldLabel>
      <MultiSelect
        label={label}
        all={all}
        noun={noun}
        options={options}
        value={chosen}
        onToggle={(value) => onChange(toggleFilter(filters, name, value))}
        className="w-full"
        contentClassName={width}
      />
    </Field>
  )
}

/** Every filter behind one button. */
export function FilterPopover({
  view,
  filters,
  onChange,
}: {
  view: AnalyticsView
  filters: UsageFilters
  onChange: (filters: UsageFilters) => void
}) {
  const count = filterCount(filters)
  const [ranges, setRanges] = useState(false)
  const list = { view, filters, onChange }

  return (
    <Popover onOpenChange={(open) => open && setRanges(Object.keys(filters.ranges).length > 0)}>
      <PopoverTrigger
        render={
          <Button variant="value" aria-label={count ? `Filters, ${count} active` : 'Filters'} />
        }
      >
        <ListFilterIcon data-icon="inline-start" />
        Filters
        {count > 0 && <Badge variant="count">{count}</Badge>}
      </PopoverTrigger>
      <PopoverContent flush align="end" aria-label="Filters" className="w-87 overflow-hidden">
        <div className="grid min-h-0 gap-3.5 overflow-y-auto p-3.5 [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]">
          <Choice
            label="Kind"
            value={filters.kind}
            onChange={(kind) => onChange({ ...filters, kind })}
            options={[
              ['all', 'All'],
              ['transcription', 'Transcription'],
              ['cleanup', 'Cleanup'],
            ]}
          />
          <ListChoice name="models" {...list} />
          <div className="grid grid-cols-2 gap-2.5">
            <ListChoice name="apps" {...list} />
            <ListChoice name="projects" {...list} />
          </div>
          <Choice
            label="Cost"
            value={filters.costAvailability}
            onChange={(costAvailability) => onChange({ ...filters, costAvailability })}
            options={[
              ['all', 'All'],
              ['known', 'Recorded'],
              ['unknown', 'Not recorded'],
            ]}
          />
          <Collapsible open={ranges} onOpenChange={setRanges}>
            <CollapsibleTrigger
              render={<Button variant="expander" size="xs" className="-ml-2 w-fit" />}
            >
              <ChevronRight className="transition-[rotate] duration-420 ease-spring group-aria-expanded/button:rotate-90" />
              Ranges
              <span className="font-normal text-muted-foreground">
                cost, length, latency, words
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="grid gap-3.5 pt-3.5 pb-1">
                {numberKeys.map((key) => (
                  <RangeFilter
                    key={key}
                    name={key}
                    rows={view.all}
                    value={filters.ranges[key]}
                    onChange={(range) => onChange(withRange(filters, key, range))}
                  />
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
        <div className="flex min-h-11 shrink-0 items-center justify-between border-t py-1.75 pr-2 pl-3.5 text-xs text-muted-foreground">
          <span aria-live="polite" data-testid="filtered-requests" className="tabular-nums">
            <b className="font-medium text-foreground">{integer(view.rows.length)}</b> of{' '}
            {plural(view.inRange.length, 'request')}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={!count}
            onClick={() => onChange(emptyFilters())}
          >
            Reset
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

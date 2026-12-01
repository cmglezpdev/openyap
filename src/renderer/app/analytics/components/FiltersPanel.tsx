import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NumberRange } from '@/analytics/components/NumberRange'
import { SelectControl } from '@/analytics/components/SelectControl'
import { datePreset } from '@/analytics/domain/dates'
import type { DatePreset } from '@/analytics/domain/dates'
import { activeFilterLabels, emptyFilters, filterErrors } from '@/analytics/domain/filters'
import type { UsageFilters } from '@/analytics/domain/types'
import { number } from '@/analytics/format'

const presets = [
  { value: 'all', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'month', label: 'This month' },
] as const satisfies readonly { value: DatePreset; label: string }[]

function currentPreset(filters: UsageFilters): DatePreset | 'custom' {
  return (
    presets.find((preset) => {
      const range = datePreset(preset.value)

      return range.from === filters.from && range.to === filters.to
    })?.value ?? 'custom'
  )
}

export function FiltersPanel({
  filters,
  models,
  count,
  total,
  onChange,
}: {
  filters: UsageFilters
  models: string[]
  count: number
  total: number
  onChange(filters: UsageFilters): void
}) {
  const update = <K extends keyof UsageFilters>(key: K, value: UsageFilters[K]): void => {
    onChange({ ...filters, [key]: value })
  }

  const active = activeFilterLabels(filters)
  const errors = filterErrors(filters)
  const preset = currentPreset(filters)

  return (
    <section className="space-y-3" aria-label="Filters">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted-foreground">
          Search text
          <Input
            type="search"
            placeholder="Search the text of requests"
            value={filters.query}
            onChange={(event) => {
              update('query', event.target.value)
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          From
          <Input
            type="date"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(event) => {
              update('from', event.target.value)
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          To
          <Input
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(event) => {
              update('to', event.target.value)
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Date range
          <NativeSelect
            aria-label="Date range"
            className="text-foreground"
            value={preset}
            onChange={(event) => {
              const selected = presets.find((option) => option.value === event.target.value)

              if (selected) onChange({ ...filters, ...datePreset(selected.value) })
            }}
          >
            {preset === 'custom' && (
              <NativeSelectOption value="custom">Custom range</NativeSelectOption>
            )}
            {presets.map((option) => (
              <NativeSelectOption key={option.value} value={option.value}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        <SelectControl
          label="Kind"
          value={filters.kind}
          options={[
            { value: 'all', label: 'All requests' },
            { value: 'transcription', label: 'Transcription' },
            { value: 'cleanup', label: 'Cleanup' },
          ]}
          onChange={(kind) => {
            update('kind', kind)
          }}
        />
        <SelectControl
          label="Cost availability"
          value={filters.costAvailability}
          options={[
            { value: 'all', label: 'All costs' },
            { value: 'known', label: 'With cost' },
            { value: 'unknown', label: 'Without cost' },
          ]}
          onChange={(costAvailability) => {
            update('costAvailability', costAvailability)
          }}
        />
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Models
          <NativeSelect
            multiple
            aria-label="Models"
            value={filters.models}
            className="h-20 rounded-lg border bg-background px-3 py-2 text-sm text-foreground"
            onChange={(event) => {
              update(
                'models',
                Array.from(event.target.selectedOptions, (option) => option.value),
              )
            }}
          >
            {models.map((model) => (
              <NativeSelectOption key={model}>{model}</NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        <Button
          variant="secondary"
          className="self-end"
          onClick={() => {
            onChange(emptyFilters())
          }}
        >
          Reset filters
        </Button>
      </div>
      <Collapsible className="rounded-lg border p-3">
        <CollapsibleTrigger render={<Button variant="ghost" className="h-auto p-0 text-sm" />}>
          Advanced filters
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <NumberRange
              label="Cost, USD"
              value={filters.cost}
              onChange={(value) => {
                update('cost', value)
              }}
            />
            <NumberRange
              label="Audio seconds"
              value={filters.audio}
              onChange={(value) => {
                update('audio', value)
              }}
            />
            <NumberRange
              label="Elapsed, ms"
              value={filters.elapsed}
              onChange={(value) => {
                update('elapsed', value)
              }}
            />
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Record ID
              <Input
                inputMode="numeric"
                placeholder="Exact ID"
                value={filters.identifier}
                onChange={(event) => {
                  update('identifier', event.target.value)
                }}
              />
            </label>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Ranges exclude requests with no recorded value. Audio seconds exclude cleanup requests.
          </p>
        </CollapsibleContent>
      </Collapsible>
      <p className="text-xs text-muted-foreground" data-testid="filter-count">
        {number(count)} of {number(total)} requests
      </p>
      {!!active.length && (
        <ul className="flex flex-wrap gap-2" aria-label="Active filters">
          {active.map((label) => (
            <li key={label} className="rounded-md bg-muted px-2 py-1 text-xs">
              {label}
            </li>
          ))}
        </ul>
      )}
      {!!errors.length && (
        <div role="alert" className="space-y-1 text-sm text-destructive">
          {errors.map((error) => (
            <p key={error}>{error}</p>
          ))}
        </div>
      )}
    </section>
  )
}

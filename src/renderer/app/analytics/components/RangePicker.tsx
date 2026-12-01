import { useId, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, CornerDownLeft } from 'lucide-react'
import {
  dateInput,
  dayCount,
  localDate,
  longDay,
  presets,
  rangeLabel,
  readDay,
} from '@/analytics/domain/dates'
import type { DatePreset, DateRange, Days } from '@/analytics/domain/dates'
import { plural } from '@/analytics/format'
import { Button } from '@/components/ui/button'
import { RangeCalendar } from '@/components/ui/calendar'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ToggleCheck } from '@/components/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const options = [...presets, { value: 'custom', label: 'Custom' }] as const

function RangePanel({
  preset: initial,
  days,
  today,
  onApply,
}: {
  preset: DatePreset | 'custom'
  days: Days
  today: string
  onApply: (range: DateRange) => void
}) {
  const id = useId()
  const start = useRef<HTMLInputElement>(null)
  const [preset, setPreset] = useState<DatePreset | 'custom'>(initial)
  const [text, setText] = useState({ from: longDay(days.from), to: longDay(days.to) })
  const [picking, setPicking] = useState(false)
  // A new calendar forgets its first click.
  const [calendar, setCalendar] = useState(0)
  const from = readDay(text.from, today)
  const to = readDay(text.to, today)
  const wrong = { from: !from || from > today, to: !to || to > today }
  const reversed = Boolean(from && to && from > to)
  const valid = from && to && !wrong.from && !wrong.to && !reversed ? { from, to } : null
  const [shown, setShown] = useState(days)

  if (valid && !picking && (valid.from !== shown.from || valid.to !== shown.to)) setShown(valid)

  function fill(next: Days) {
    setPreset('custom')
    setText({ from: longDay(next.from), to: longDay(next.to) })
  }

  function apply() {
    if (!valid || picking) return

    onApply(preset === 'custom' ? { preset, ...valid } : { preset })
  }

  function choose(value: DatePreset | 'custom') {
    if (value !== 'custom') {
      onApply({ preset: value })

      return
    }

    setPreset(value)
    start.current?.focus()
    start.current?.select()
  }

  const fields = [
    ['from', 'Start'],
    ['to', 'End'],
  ] as const

  return (
    <div className="grid grid-cols-[148px_auto]">
      <div className="border-r p-2">
        <ToggleGroup
          variant="option"
          orientation="vertical"
          spacing={0.25}
          aria-label="Presets"
          value={[preset]}
          // A second press on the chosen preset gives no value, and applies it again.
          onValueChange={([next]) => choose((next as DatePreset | 'custom') ?? preset)}
          className="w-full justify-start"
        >
          {options.map(({ value, label }) => (
            <ToggleGroupItem key={value} value={value}>
              {label}
              <ToggleCheck />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div>
        <RangeCalendar
          key={calendar}
          className="mx-3.5 mt-3 mb-2.5"
          value={{ from: localDate(shown.from), to: localDate(shown.to) }}
          max={localDate(today)}
          onPreview={(next) => {
            setPicking(next !== null)
            if (next) fill({ from: dateInput(next.from), to: dateInput(next.to) })
          }}
          onChange={(next) => fill({ from: dateInput(next.from), to: dateInput(next.to) })}
        />
        <form
          className="grid grid-cols-[132px_132px_1fr] items-end gap-2.5 border-t px-3.5 py-3"
          onSubmit={(event) => {
            event.preventDefault()
            apply()
          }}
        >
          {fields.map(([key, label]) => (
            <Field key={key}>
              <FieldLabel size="sm" htmlFor={`${id}${key}`}>
                {label}
              </FieldLabel>
              <Input
                ref={key === 'from' ? start : undefined}
                id={`${id}${key}`}
                placeholder="Nov 30, 2026"
                autoComplete="off"
                spellCheck={false}
                value={text[key]}
                aria-invalid={wrong[key] || (key === 'to' && reversed) || undefined}
                onChange={(event) => {
                  setPreset('custom')
                  setText({ ...text, [key]: event.target.value })
                  if (!picking) return

                  setPicking(false)
                  setCalendar(calendar + 1)
                }}
                onBlur={() => {
                  const day = readDay(text[key], today)

                  if (day) setText({ ...text, [key]: longDay(day) })
                }}
              />
            </Field>
          ))}
          <div className="flex h-8 items-center justify-end gap-3">
            <span aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
              {reversed
                ? 'Ends before it starts'
                : valid && plural(dayCount(valid.from, valid.to), 'day')}
            </span>
            <Button type="submit" disabled={!valid || picking}>
              Apply
              <CornerDownLeft data-icon="inline-end" />
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function RangePicker({
  range,
  days,
  today,
  onChange,
}: {
  range: DateRange
  /** The days of the range, with the presets resolved. */
  days: Days
  today: string
  onChange: (range: DateRange) => void
}) {
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const label = rangeLabel(range)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button variant="value" className="max-w-65" aria-label={`Date range, ${label}`} />}
      >
        <CalendarDays data-icon="inline-start" />
        <span key={label} className="animate-title truncate">
          {label}
        </span>
        <ChevronDown
          data-icon="inline-end"
          className="size-3.5 transition-[rotate] duration-420 ease-spring in-aria-expanded:rotate-180"
        />
      </PopoverTrigger>
      <PopoverContent
        ref={panel}
        flush
        align="end"
        aria-label="Date range"
        initialFocus={() =>
          panel.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? true
        }
      >
        <RangePanel
          preset={range.preset}
          days={days}
          today={today}
          onApply={(next) => {
            setOpen(false)
            onChange(next)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

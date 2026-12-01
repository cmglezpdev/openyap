import * as React from 'react'
import { addMonths, isLastDayOfMonth, isSameDay, startOfMonth } from 'date-fns'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import {
  DayPicker,
  type ChevronProps,
  type DayButtonProps,
  type MonthGridProps,
} from 'react-day-picker'
import { cn } from 'cn'

import { buttonVariants } from '@/components/ui/button'

type DateRange = { from: Date; to: Date }

const arrow = cn(
  buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
  'absolute top-0 z-1 aria-disabled:pointer-events-none aria-disabled:opacity-50'
)

function CalendarChevron({ orientation }: ChevronProps) {
  return orientation === 'left' ? <ChevronLeftIcon /> : <ChevronRightIcon />
}

// A new month is a new grid, so its slide starts again.
function CalendarGrid({ className, ...props }: MonthGridProps) {
  return (
    <table
      key={props['aria-label']}
      className={cn(
        'border-separate border-spacing-x-0 border-spacing-y-0 group-data-[direction=next]/calendar:animate-slide group-data-[direction=next]/calendar:[--slide-from:22px] group-data-[direction=previous]/calendar:animate-slide group-data-[direction=previous]/calendar:[--slide-from:-22px]',
        className
      )}
      {...props}
    />
  )
}

function CalendarDay({
  day: _day,
  modifiers,
  className,
  ...props
}: DayButtonProps) {
  const ref = React.useRef<HTMLButtonElement>(null)

  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus({ preventScroll: true })
  }, [modifiers.focused])

  return (
    <button
      ref={ref}
      className={cn(
        'relative grid size-8.5 place-items-center rounded-[9px] text-sm tabular-nums press outline-0 hover:bg-foreground/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:text-muted-foreground disabled:opacity-35',
        (modifiers.start || modifiers.end) &&
          'bg-primary font-medium text-primary-foreground hover:bg-primary',
        modifiers.pending &&
          'bg-primary/70 text-primary-foreground hover:bg-primary/70',
        modifiers.today &&
          'after:absolute after:bottom-1 after:size-1 after:rounded-full after:bg-current after:opacity-60',
        className
      )}
      {...props}
    />
  )
}

// The first day that the person picks starts a range and the second ends it, in any order.
function RangeCalendar({
  value,
  onChange,
  onPreview,
  min,
  max: maxProp,
  numberOfMonths = 2,
  className,
  'aria-label': label = 'Date range',
}: {
  value: DateRange | null
  onChange: (range: DateRange) => void
  /** The range under the pointer while only its first day is picked, and then null. */
  onPreview?: (range: DateRange | null) => void
  min?: Date
  max?: Date
  numberOfMonths?: number
  className?: string
  'aria-label'?: string
}) {
  const [today] = React.useState(() => new Date())
  const max = maxProp ?? today
  const [anchor, setAnchor] = React.useState<Date | null>(null)
  const [hover, setHover] = React.useState<Date | null>(null)
  const [direction, setDirection] = React.useState<'next' | 'previous'>()
  const [shown, setShown] = React.useState(value?.to.getTime())
  const first = (last: Date) =>
    startOfMonth(addMonths(last, 1 - numberOfMonths))
  const [month, setMonth] = React.useState(() => first(value?.to ?? max))

  function move(next: Date) {
    if (next.getTime() === month.getTime()) return

    setDirection(next > month ? 'next' : 'previous')
    setMonth(next)
  }

  // A range from outside, such as a preset, moves the calendar to its end.
  if (shown !== value?.to.getTime()) {
    setShown(value?.to.getTime())

    if (
      value &&
      (value.to < month || value.to >= addMonths(month, numberOfMonths))
    )
      move(first(value.to))
  }

  function between(a: Date, b: Date): DateRange {
    return a < b ? { from: a, to: b } : { from: b, to: a }
  }

  function preview(day: Date) {
    if (!anchor || (min && day < min && !isSameDay(day, min)) || day > max)
      return

    setHover(day)
    onPreview?.(between(anchor, day))
  }

  function pick(day: Date) {
    if (!anchor) {
      setAnchor(day)
      setHover(day)
      onPreview?.({ from: day, to: day })

      return
    }

    const range = between(anchor, day)

    setAnchor(null)
    setHover(null)
    setShown(range.to.getTime())
    onPreview?.(null)
    onChange(range)
  }

  const range = anchor ? between(anchor, hover ?? anchor) : value
  const single = range !== null && isSameDay(range.from, range.to)
  const pending =
    anchor && hover && !isSameDay(anchor, hover) ? hover : undefined

  return (
    <div
      role="group"
      aria-label={label}
      data-slot="calendar"
      className={cn('w-fit select-none', className)}
    >
      <DayPicker
        data-direction={direction}
        month={month}
        onMonthChange={move}
        startMonth={min}
        endMonth={max}
        numberOfMonths={numberOfMonths}
        navLayout="around"
        weekStartsOn={1}
        disabled={[{ after: max }, ...(min ? [{ before: min }] : [])]}
        onDayClick={(day, modifiers) => {
          if (!modifiers.disabled) pick(day)
        }}
        onDayMouseEnter={preview}
        onDayFocus={preview}
        className="group/calendar"
        modifiers={{
          selected: range ?? undefined,
          band: single ? undefined : (range ?? undefined),
          start: range?.from,
          end: range?.to,
          pending,
          firstOfMonth: (day) => day.getDate() === 1,
          lastOfMonth: (day) => isLastDayOfMonth(day),
          alone: (day) =>
            range !== null &&
            ((isSameDay(day, range.from) &&
              (day.getDay() === 0 || isLastDayOfMonth(day))) ||
              (isSameDay(day, range.to) &&
                (day.getDay() === 1 || day.getDate() === 1))),
        }}
        modifiersClassNames={{
          band: anchor
            ? 'before:bg-foreground/6 before:opacity-100'
            : 'before:bg-selected before:opacity-100',
          start: 'before:left-px before:rounded-l-[9px]',
          end: 'before:right-px before:rounded-r-[9px]',
          alone: 'before:opacity-0!',
          firstOfMonth: 'before:rounded-l-[9px]',
          lastOfMonth: 'before:rounded-r-[9px]',
        }}
        classNames={{
          months: 'relative flex gap-6',
          month: 'relative',
          month_caption: 'mb-2 flex h-7 items-center justify-center',
          caption_label: 'text-sm font-medium',
          button_previous: cn(arrow, 'left-0'),
          button_next: cn(arrow, 'right-0'),
          weekday:
            'h-6 w-8.5 p-0 align-top text-[11px] leading-5 font-normal text-muted-foreground',
          // A cell of the next or the previous month is empty, so it has no band.
          outside: 'invisible',
          day: 'relative h-9 w-8.5 p-0 pb-0.5 align-top before:absolute before:inset-x-0 before:top-px before:h-8 before:opacity-0 before:transition-opacity before:duration-120 first:before:rounded-l-[9px] last:before:rounded-r-[9px]',
        }}
        components={{
          Chevron: CalendarChevron,
          DayButton: CalendarDay,
          MonthGrid: CalendarGrid,
        }}
        labels={{
          labelPrevious: () => 'Previous month',
          labelNext: () => 'Next month',
        }}
      />
    </div>
  )
}

export { RangeCalendar, type DateRange }

import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from 'cn'
import { CheckIcon } from 'lucide-react'

const steps: Record<string, (at: number, last: number) => number> = {
  ArrowDown: (at, last) => Math.min(at + 1, last),
  ArrowUp: (at) => Math.max(at - 1, 0),
  Home: () => 0,
  End: (_at, last) => last,
}

// Rows of which one is chosen. Arrows move the focus, and choose only with chooseOnFocus.
function ChoiceList({
  className,
  chooseOnFocus = false,
  ...props
}: React.ComponentProps<'div'> & { chooseOnFocus?: boolean }) {
  return (
    <div
      data-slot="choice-list"
      role="radiogroup"
      className={cn('marker-scope', className)}
      onKeyDown={(event) => {
        const step = steps[event.key]

        const choices = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            '[role=radio]:not(:disabled)'
          ),
        ]

        const at = choices.findIndex((choice) => choice === event.target)

        if (!step || at < 0) return

        const next = choices[step(at, choices.length - 1)]

        event.preventDefault()
        next?.focus()
        if (chooseOnFocus && next !== event.target) next?.click()
      }}
      {...props}
    />
  )
}

// Glides behind the chosen row. It is the first child of the list.
function ChoiceMarker({
  className,
  variant = 'line',
  ...props
}: React.ComponentProps<'span'> & { variant?: 'line' | 'plain' }) {
  return (
    <span
      aria-hidden="true"
      data-slot="choice-marker"
      className={cn(
        'marker bg-selected',
        variant === 'plain' && 'rounded-[8px]',
        className
      )}
      {...props}
    />
  )
}

const choiceRowVariants = cva(
  'group/choice relative items-center text-left transition-colors duration-140 not-data-disabled:hover:bg-foreground/3 data-checked:marker-anchor data-disabled:opacity-50',
  {
    variants: {
      variant: {
        // A line of a bordered list. Lines out of sight are not drawn.
        line: 'border-t px-3.5 text-sm leading-4.5 [contain-intrinsic-size:auto_50px] [content-visibility:auto]',
        plain: 'rounded-[8px] px-2 text-xs leading-4',
      },
      size: {
        sm: 'min-h-8',
        default: 'min-h-11',
        // A row with a second line of detail.
        lg: 'min-h-12.5',
      },
    },
    defaultVariants: {
      variant: 'line',
      size: 'default',
    },
  }
)

// The whole row chooses. Another control in the row needs `relative` to be above it.
function ChoiceRow({
  className,
  variant,
  size,
  checked,
  disabled = false,
  tabStop,
  label,
  onChoose,
  children,
  ...props
}: Omit<React.ComponentProps<'div'>, 'onClick'> &
  VariantProps<typeof choiceRowVariants> & {
    checked: boolean
    disabled?: boolean
    /** Tab reaches only this row of the list. */
    tabStop: boolean
    label: string
    onChoose: () => void
  }) {
  return (
    <div
      data-slot="choice-row"
      data-checked={checked || undefined}
      data-disabled={disabled || undefined}
      className={cn(choiceRowVariants({ variant, size }), className)}
      onClick={(event) => {
        const inner =
          event.target instanceof Element && event.target.closest('button, a')

        if (!inner && !disabled) onChoose()
      }}
      {...props}
    >
      <button
        type="button"
        role="radio"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        tabIndex={tabStop ? 0 : -1}
        onClick={onChoose}
        className="absolute inset-0 scroll-mt-28 scroll-mb-4 rounded-[inherit] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      />
      {children}
    </div>
  )
}

// The check at the end of a row. An empty ring shows under the pointer.
function ChoiceCheck() {
  return (
    <span
      aria-hidden="true"
      data-slot="choice-check"
      className="grid size-4.5 shrink-0 scale-40 place-items-center rounded-full text-primary-foreground opacity-0 inset-ring inset-ring-input transition-[scale,opacity,background-color,box-shadow] duration-[460ms,140ms,200ms,200ms] ease-pop group-hover/choice:scale-100 group-hover/choice:opacity-100 group-data-checked/choice:scale-100 group-data-checked/choice:bg-primary group-data-checked/choice:opacity-100 group-data-checked/choice:inset-ring-transparent group-data-disabled/choice:opacity-0"
    >
      <CheckIcon className="size-2.75 stroke-[3.2] transition-[stroke-dashoffset] delay-80 duration-260 ease-smooth [stroke-dasharray:24] [stroke-dashoffset:24] group-data-checked/choice:[stroke-dashoffset:0]" />
    </span>
  )
}

export { ChoiceCheck, ChoiceList, ChoiceMarker, ChoiceRow }

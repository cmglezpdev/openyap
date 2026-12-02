import * as React from 'react'
import { cn } from 'cn'

// Ranked rows with a bar under each. Every row and the header share the columns in --columns.
function BarList({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="bar-list"
      className={cn('group/bar-list text-sm', className)}
      {...props}
    />
  )
}

function BarListHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      aria-hidden="true"
      data-slot="bar-list-header"
      className={cn(
        'grid grid-cols-(--columns) gap-x-2 pb-1 text-xs leading-4 text-muted-foreground',
        className
      )}
      {...props}
    />
  )
}

function BarListBody({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      role="list"
      data-slot="bar-list-body"
      className={cn('relative', className)}
      {...props}
    />
  )
}

// A row that can be pressed. `share` is the length of its bar, from 0 to 1.
function BarListItem({
  id,
  share,
  pressed,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<'button'>, 'id'> & {
  id: string
  share: number
  pressed: boolean
}) {
  return (
    <div role="listitem" data-key={id}>
      <button
        type="button"
        aria-pressed={pressed}
        data-slot="bar-list-item"
        className={cn(
          'group/bar-list-item relative isolate grid w-full grid-cols-(--columns) items-center gap-x-2 gap-y-1.75 pt-1.75 pb-2.25 text-left outline-none before:absolute before:inset-x-[-8px] before:inset-y-0 before:-z-1 before:rounded-md before:transition-colors before:duration-160 hover:before:bg-foreground/4 focus-visible:before:ring-3 focus-visible:before:ring-ring/50 focus-visible:before:ring-inset aria-pressed:before:bg-foreground/4',
          className
        )}
        {...props}
      >
        {children}
        <span
          aria-hidden="true"
          className="col-span-full h-1 overflow-hidden rounded-full bg-foreground/6"
        >
          <span
            className="block h-full w-(--share) rounded-full bg-chart-2 transition-[width,background-color] duration-[520ms,160ms] ease-smooth group-hover/bar-list-item:bg-chart-1! group-has-[[data-slot=bar-list-item]:hover]/bar-list:bg-chart-4 group-aria-pressed/bar-list-item:bg-chart-1! starting:w-0"
            style={{ '--share': `${share * 100}%` } as React.CSSProperties}
          />
        </span>
      </button>
    </div>
  )
}

// A value at the end of a row. The main one is the value that the bars show.
function BarListValue({
  className,
  main = false,
  ...props
}: React.ComponentProps<'span'> & { main?: boolean }) {
  return (
    <span
      data-slot="bar-list-value"
      className={cn(
        'text-right whitespace-nowrap tabular-nums',
        main
          ? 'text-foreground in-data-[slot=bar-list-item]:font-medium'
          : 'text-muted-foreground',
        className
      )}
      {...props}
    />
  )
}

export { BarList, BarListHeader, BarListBody, BarListItem, BarListValue }

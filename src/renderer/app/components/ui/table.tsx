import { ArrowDownIcon } from 'lucide-react'
import { cn } from 'cn'

// The box scrolls in both directions, and the header stays at its top.
function Table({
  className,
  containerClassName,
  ...props
}: React.ComponentProps<'table'> & { containerClassName?: string }) {
  return (
    <div
      data-slot="table-container"
      className={cn(
        'w-full overflow-auto rounded-xl border bg-surface [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]',
        containerClassName
      )}
    >
      <table
        data-slot="table"
        className={cn(
          'w-full border-separate border-spacing-0 text-sm leading-4.5',
          className
        )}
        {...props}
      />
    </div>
  )
}

function TableHeader({ ...props }: React.ComponentProps<'thead'>) {
  return <thead data-slot="table-header" {...props} />
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return (
    <tbody
      data-slot="table-body"
      className={cn('[&>tr:last-child>td]:border-b-0', className)}
      {...props}
    />
  )
}

function TableRow({
  className,
  interactive = false,
  selected = false,
  ...props
}: React.ComponentProps<'tr'> & {
  interactive?: boolean
  selected?: boolean
}) {
  return (
    <tr
      data-slot="table-row"
      data-state={selected ? 'selected' : undefined}
      className={cn(
        'transition-colors duration-120 outline-none focus-visible:bg-foreground/4 data-[state=selected]:bg-selected',
        interactive && 'hover:bg-foreground/4',
        className
      )}
      {...props}
    />
  )
}

// With onSort the header is a button. Pass the current order, or false for another column.
function TableHead({
  className,
  numeric = false,
  sort = false,
  onSort,
  children,
  ...props
}: React.ComponentProps<'th'> & {
  numeric?: boolean
  sort?: 'asc' | 'desc' | false
  onSort?: () => void
}) {
  return (
    <th
      data-slot="table-head"
      aria-sort={
        sort ? (sort === 'asc' ? 'ascending' : 'descending') : undefined
      }
      className={cn(
        'sticky top-0 z-1 h-9 border-b bg-surface px-3 text-left text-xs font-medium whitespace-nowrap text-muted-foreground',
        numeric && 'text-right',
        className
      )}
      {...props}
    >
      {onSort ? (
        <button
          type="button"
          data-slot="table-sort"
          data-sort={sort || undefined}
          onClick={onSort}
          className="group/sort -mx-1.5 inline-flex h-6 items-center gap-1 rounded-sm px-1.5 press outline-none hover:bg-muted/50 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-sort:text-foreground"
        >
          {numeric && <TableSortIcon />}
          {children}
          {!numeric && <TableSortIcon />}
        </button>
      ) : (
        children
      )}
    </th>
  )
}

function TableSortIcon() {
  return (
    <ArrowDownIcon
      aria-hidden="true"
      className="size-3 opacity-0 transition-[opacity,rotate] duration-[160ms,420ms] ease-spring group-hover/sort:opacity-50 group-data-sort/sort:opacity-100 group-data-[sort=asc]/sort:rotate-180"
    />
  )
}

function TableCell({
  className,
  numeric = false,
  ...props
}: React.ComponentProps<'td'> & { numeric?: boolean }) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'h-10 border-b px-3 text-left whitespace-nowrap',
        numeric && 'text-right tabular-nums',
        className
      )}
      {...props}
    />
  )
}

export { Table, TableHeader, TableBody, TableHead, TableRow, TableCell }

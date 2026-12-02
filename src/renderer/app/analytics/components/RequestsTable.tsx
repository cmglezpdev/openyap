import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import {
  columnOrderingFeature,
  columnVisibilityFeature,
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_basic,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import type { ColumnDef } from '@tanstack/react-table'
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  RotateCcw,
  WandSparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { RequestDetail } from '@/analytics/components/RequestDetail'
import { useColumnDrag } from '@/analytics/components/use-column-drag'
import { shortDay } from '@/analytics/domain/dates'
import { placeLabel } from '@/analytics/domain/rows'
import type { UsageRow } from '@/analytics/domain/rows'
import { integer, latency, timeOfDay } from '@/analytics/format'
import { modelName } from '@/analytics/models'
import {
  columnIds,
  defaultPreferences,
  loadPreferences,
  moveColumn,
  nextSort,
  pageSizes,
  savePreferences,
} from '@/analytics/table-preferences'
import type { ColumnId, TablePreferences } from '@/analytics/table-preferences'
import { Logo } from '@/components/logo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { OptionSelect } from '@/components/ui/option-select'
import {
  Table,
  TableBody,
  TableCell,
  TableDetail,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { labOf } from '@/lib/logos'

const features = tableFeatures({
  columnOrderingFeature,
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
})

type Column = {
  label: string
  numeric?: boolean
  /** Sorts last in both directions when it is undefined. Without it, the column does not sort. */
  sort?: (row: UsageRow) => string | number | undefined
  cell: (row: UsageRow) => ReactNode
}

const dash = <span className="text-muted-foreground">–</span>

const orDash = (value: number | null, draw: (value: number) => string) =>
  value === null ? dash : draw(value)

const columns: Record<ColumnId, Column> = {
  time: {
    label: 'Time',
    sort: (row) => row.at,
    cell: (row) => (
      <span className="inline-flex gap-2 tabular-nums">
        <span className="min-w-11.5">{shortDay(row.day)}</span>
        <span className="text-muted-foreground">{timeOfDay(row.at)}</span>
      </span>
    ),
  },
  model: {
    label: 'Model',
    sort: (row) => modelName(row.model).toLowerCase(),
    cell: (row) => (
      <span className="flex items-center gap-2">
        <Logo id={labOf(row.model).id} />
        {modelName(row.model)}
      </span>
    ),
  },
  kind: {
    label: 'Kind',
    sort: (row) => row.kind,
    cell: (row) =>
      row.kind === 'transcription' ? (
        <Badge variant="secondary">
          <AudioLines />
          Transcription
        </Badge>
      ) : (
        <Badge variant="outline">
          <WandSparkles />
          Cleanup
        </Badge>
      ),
  },
  app: {
    label: 'App',
    sort: (row) => row.target?.appName.toLowerCase(),
    cell: (row) =>
      row.target ? (
        row.target.appName
      ) : (
        <span className="text-muted-foreground">{placeLabel('app', row)}</span>
      ),
  },
  project: {
    label: 'Project',
    sort: (row) => row.target?.project?.toLowerCase(),
    cell: (row) => row.target?.project ?? dash,
  },
  text: {
    label: 'Text',
    cell: (row) => (
      <span className="block max-w-65 truncate text-muted-foreground">{row.text || '–'}</span>
    ),
  },
  words: {
    label: 'Words',
    numeric: true,
    sort: (row) => row.words ?? undefined,
    cell: (row) => orDash(row.words, integer),
  },
  audio: {
    label: 'Audio',
    numeric: true,
    sort: (row) => row.audioSeconds ?? undefined,
    cell: (row) => orDash(row.audioSeconds, (value) => `${value.toFixed(1)} s`),
  },
  tokens: {
    label: 'Tokens',
    numeric: true,
    sort: (row) =>
      row.inputTokens === null ? undefined : row.inputTokens + (row.outputTokens ?? 0),
    cell: (row) =>
      orDash(row.inputTokens, (value) => `${integer(value)} / ${integer(row.outputTokens ?? 0)}`),
  },
  latency: {
    label: 'Latency',
    numeric: true,
    sort: (row) => row.elapsedMs ?? undefined,
    cell: (row) => orDash(row.elapsedMs, latency),
  },
  // The same number of decimals in every row, so the points line up.
  cost: {
    label: 'Cost',
    numeric: true,
    sort: (row) => row.costUsd ?? undefined,
    cell: (row) => orDash(row.costUsd, (value) => `$${value.toFixed(5)}`),
  },
}

const columnDefs = columnIds.map((id): ColumnDef<typeof features, UsageRow> => ({
  id,
  accessorFn: columns[id].sort ?? (() => undefined),
  enableSorting: Boolean(columns[id].sort),
  sortFn: sortFn_basic,
  sortUndefined: 'last',
}))

// The details stay in the table until they are closed.
function DetailRow({
  open,
  colSpan,
  children,
}: {
  open: boolean
  colSpan: number
  children: () => ReactNode
}) {
  const [shown, setShown] = useState(open)
  const [expanded, setExpanded] = useState(false)

  if (open && !shown) setShown(true)

  // It mounts closed, because a panel that mounts open does not animate.
  useEffect(() => {
    const timer = open
      ? setTimeout(() => setExpanded(true))
      : setTimeout(() => {
          setExpanded(false)
          setShown(false)
        }, 300)

    return () => clearTimeout(timer)
  }, [open])

  if (!shown) return null

  return (
    <TableDetail colSpan={colSpan}>
      <Collapsible open={open && expanded}>
        <CollapsibleContent>{children()}</CollapsibleContent>
      </Collapsible>
    </TableDetail>
  )
}

const Cells = memo(function Cells({ row, ids }: { row: UsageRow; ids: ColumnId[] }) {
  return ids.map((id) => (
    <TableCell key={id} numeric={columns[id].numeric}>
      {columns[id].cell(row)}
    </TableCell>
  ))
})

function focusSibling(event: KeyboardEvent<HTMLElement>, step: 1 | -1) {
  const rows = Array.from(
    event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[data-usage-id]') ?? [],
  )

  rows[rows.indexOf(event.currentTarget) + step]?.focus()
}

/** Every request of the range and the filters. */
export const RequestsTable = memo(function RequestsTable({
  rows,
  all,
  query,
}: {
  rows: UsageRow[]
  /** The requests before the filters, to find the rest of a dictation. */
  all: UsageRow[]
  /** The first page shows again only when this changes, not when new requests arrive. */
  query: unknown
}) {
  const [preferences, setPreferences] = useState(loadPreferences)
  const [wantedPage, setPageIndex] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const [source, setSource] = useState(query)
  const body = useRef<HTMLTableSectionElement>(null)
  const wanted = useRef<number | null>(null)
  const { order, hidden, sort, size } = preferences
  const pageSize = Number(size)

  if (source !== query) {
    setSource(query)
    setPageIndex(0)
    setOpen(null)
  }

  const last = Math.max(0, Math.ceil(rows.length / pageSize) - 1)
  const pageIndex = Math.min(wantedPage, last)
  const sorting = useMemo(() => [sort], [sort])

  const columnVisibility = useMemo(
    () => Object.fromEntries(hidden.map((id) => [id, false])),
    [hidden],
  )

  const table = useTable({
    features,
    columns: columnDefs,
    data: rows,
    getRowId: (row) => String(row.id),
    state: {
      sorting,
      columnVisibility,
      columnOrder: order,
      pagination: { pageIndex, pageSize },
    },
    autoResetPageIndex: false,
  })

  const ids = useMemo(() => order.filter((id) => !hidden.includes(id)), [order, hidden])
  const shown = table.getRowModel().rows

  function change(patch: Partial<TablePreferences>) {
    const next = { ...preferences, ...patch }

    setPreferences(next)
    savePreferences(next)
  }

  function goTo(index: number) {
    setPageIndex(index)
    setOpen(null)
  }

  // Opens the other request of a dictation, on its page.
  function reveal(row: UsageRow) {
    const index = table.getSortedRowModel().rows.findIndex((item) => item.original.id === row.id)

    if (index < 0) {
      toast('That request is hidden by the filters')

      return
    }

    wanted.current = row.id
    setPageIndex(Math.floor(index / pageSize))
    setOpen(row.id)
  }

  useEffect(() => {
    if (wanted.current === null) return

    body.current?.querySelector<HTMLElement>(`[data-usage-id="${wanted.current}"]`)?.focus()
    wanted.current = null
  })

  const drag = useColumnDrag((id, before) => change({ order: moveColumn(order, id, before) }))

  function moveWithKeys(event: KeyboardEvent, id: ColumnId) {
    const at = ids.indexOf(id)

    if (!event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return

    event.preventDefault()

    const before = event.key === 'ArrowLeft' ? ids[at - 1] : (ids[at + 2] ?? null)

    if (before !== undefined) change({ order: moveColumn(order, id, before) })
  }

  const from = rows.length ? pageIndex * pageSize + 1 : 0
  const to = Math.min(rows.length, (pageIndex + 1) * pageSize)

  return (
    <section aria-label="Requests">
      <div className="mt-2 mb-2.5 flex min-h-7 items-center justify-between gap-3">
        <div className="flex items-baseline gap-2 text-sm">
          <h2 className="font-medium">Requests</h2>
          <span className="text-muted-foreground tabular-nums">{integer(rows.length)}</span>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
            <Columns3 />
            Columns
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" aria-label="Columns">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Columns</DropdownMenuLabel>
              {order.map((id) => (
                <DropdownMenuCheckboxItem
                  key={id}
                  checked={!hidden.includes(id)}
                  disabled={id === 'time'}
                  onCheckedChange={(checked) =>
                    change({
                      hidden: checked ? hidden.filter((item) => item !== id) : [...hidden, id],
                    })
                  }
                >
                  {columns[id].label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => change({ ...defaultPreferences(), size })}>
              <RotateCcw />
              Reset columns
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Table aria-label="Requests" containerClassName="max-h-140">
        <TableHeader>
          <TableRow>
            {ids.map((id) => {
              const { label, numeric, sort: sortable } = columns[id]

              return (
                <TableHead
                  key={id}
                  scope="col"
                  data-column={id}
                  numeric={numeric}
                  sort={sort.id === id && (sort.desc ? 'desc' : 'asc')}
                  onSort={
                    sortable &&
                    (() => {
                      change({ sort: nextSort(sort, id) })
                      goTo(0)
                    })
                  }
                  dragOffset={drag.offsetOf(id)}
                  drop={drag.dropOf(id, ids)}
                  className="select-none"
                  onPointerDown={(event) => drag.start(event, id)}
                  onKeyDown={(event) => moveWithKeys(event, id)}
                >
                  {label}
                </TableHead>
              )
            })}
          </TableRow>
        </TableHeader>
        <TableBody
          ref={body}
          key={`${pageIndex} ${sort.id} ${sort.desc} ${size} ${rows.length}`}
          className="stagger"
        >
          {shown.map(({ original: row }) => {
            const isOpen = open === row.id
            const toggle = () => setOpen(isOpen ? null : row.id)

            return [
              <TableRow
                key={row.id}
                interactive
                selected={isOpen}
                tabIndex={0}
                data-usage-id={row.id}
                aria-expanded={isOpen}
                onClick={toggle}
                onKeyDown={(event) => {
                  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key] as 1 | -1 | undefined

                  if (event.key === 'Enter' || event.key === ' ') toggle()
                  else if (step) focusSibling(event, step)
                  else return

                  event.preventDefault()
                }}
              >
                <Cells row={row} ids={ids} />
              </TableRow>,
              <DetailRow key={`detail ${row.id}`} open={isOpen} colSpan={ids.length}>
                {() => (
                  <RequestDetail
                    row={row}
                    other={
                      row.sessionId === null
                        ? undefined
                        : all.find(
                            (item) =>
                              item.sessionId === row.sessionId &&
                              item.id !== row.id &&
                              item.kind !== row.kind,
                          )
                    }
                    onOther={reveal}
                  />
                )}
              </DetailRow>,
            ]
          })}
        </TableBody>
      </Table>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground tabular-nums">
        <span aria-live="polite" data-testid="table-range">
          {integer(from)} to {integer(to)} of {integer(rows.length)}
        </span>
        {rows.length > 10 && (
          <>
            <div className="ml-auto flex items-center gap-2">
              <span aria-hidden="true">Rows</span>
              <OptionSelect
                label="Rows per page"
                size="sm"
                options={pageSizes.map((value) => ({ value, label: value }))}
                value={size}
                onValueChange={(next) => {
                  change({ size: next })
                  goTo(0)
                }}
              />
            </div>
            <div className="flex items-center gap-3">
              <span>
                Page {integer(pageIndex + 1)} of {integer(last + 1)}
              </span>
              <span className="flex gap-1">
                {(
                  [
                    ['First page', ChevronsLeft, 0, pageIndex === 0],
                    ['Previous page', ChevronLeft, pageIndex - 1, pageIndex === 0],
                    ['Next page', ChevronRight, pageIndex + 1, pageIndex >= last],
                    ['Last page', ChevronsRight, last, pageIndex >= last],
                  ] as const
                ).map(([label, Icon, index, disabled]) => (
                  <Button
                    key={label}
                    variant="outline"
                    size="icon-sm"
                    aria-label={label}
                    disabled={disabled}
                    onClick={() => goTo(index)}
                  >
                    <Icon />
                  </Button>
                ))}
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  )
})

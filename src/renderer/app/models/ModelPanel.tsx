import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Boxes,
  CircleDollarSign,
  Eye,
  EyeOff,
  RotateCw,
  Search,
  SearchX,
  Sparkles,
  Type,
  Unplug,
  X,
} from 'lucide-react'
import { providerInfo } from '@shared/providers'
import { StickyBar } from '@/components/page'
import { Button } from '@/components/ui/button'
import { ChoiceList, ChoiceMarker } from '@/components/ui/choice-list'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { ItemGroup } from '@/components/ui/item'
import { OptionSelect } from '@/components/ui/option-select'
import { Skeleton } from '@/components/ui/skeleton'
import { SortButton } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useFlip } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { arrange, labsOf, typedId, unlisted } from './catalog'
import type { CatalogModel, Filter, Group, Sort } from './catalog'
import { LabFilter } from './LabFilter'
import { columns, columnWidth, ModelRow } from './ModelRow'
import { tagsOf } from './pricing'
import type { RoleUsage } from './pricing'
import { roles } from './roles'
import type { ListSource, ModelList } from './use-model-list'
import type { Role } from './use-role'

const sorts = [
  { value: 'lab', label: 'By lab', icon: <Boxes /> },
  { value: 'price', label: 'Lowest price', icon: <CircleDollarSign /> },
  { value: 'new', label: 'Newest', icon: <Sparkles /> },
  { value: 'name', label: 'By name', icon: <Type /> },
] as const

const none: CatalogModel[] = []
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

// Animating hundreds of rows drops frames, and only the first ones are on screen.
const movingRows = 40

function ColumnTitle({
  label,
  hint,
  className,
  sort,
  onSort,
}: {
  label: string
  hint?: string
  className?: string
  sort?: 'asc' | 'desc' | false
  onSort?: () => void
}) {
  const text = onSort ? (
    <SortButton numeric sort={sort} onClick={onSort}>
      {label}
    </SortButton>
  ) : (
    <span>{label}</span>
  )

  return (
    <span className={cn('flex justify-end whitespace-nowrap', className)}>
      {hint ? (
        <Tooltip>
          <TooltipTrigger render={<span />}>{label}</TooltipTrigger>
          <TooltipContent>{hint}</TooltipContent>
        </Tooltip>
      ) : (
        text
      )}
    </span>
  )
}

function Titles({
  role,
  usage,
  sort,
  plain,
  onSort,
  children,
}: {
  role: Role['role']
  usage: RoleUsage
  sort: Sort
  plain: boolean
  onSort: (sort: Sort) => void
  children: ReactNode
}) {
  const toggle = (next: Sort) => () => onSort(sort === next ? 'lab' : next)
  const { month } = usage

  const released = (
    <ColumnTitle
      label="Released"
      className={columnWidth.released[role]}
      sort={sort === 'new' && 'desc'}
      onSort={toggle('new')}
    />
  )

  const spent = month
    ? role === 'transcription'
      ? `Your last 30 days (${month.minutes.toFixed(1)} min) at this price`
      : `Your last 30 days (${compact.format(month.tokensIn)} tokens in, ${compact.format(month.tokensOut)} out) at this price`
    : 'What your last 30 days would cost with each model'

  const days = <ColumnTitle label="30 days" hint={spent} className={columnWidth.month[role]} />

  return (
    <div
      className={cn(
        columns[plain ? 'plain' : role],
        'h-9 items-center px-3.5 text-xs leading-4 font-medium text-muted-foreground',
      )}
    >
      <span className="col-span-2 flex items-center gap-2 font-normal" aria-live="polite">
        {children}
      </span>
      {plain ? null : role === 'transcription' ? (
        <>
          {released}
          {days}
          <ColumnTitle
            label="Per minute"
            sort={sort === 'price' && 'asc'}
            onSort={toggle('price')}
          />
        </>
      ) : (
        <>
          <ColumnTitle label="Context" className={columnWidth.context} />
          {released}
          {days}
          <ColumnTitle label="In /1M" sort={sort === 'price' && 'asc'} onSort={toggle('price')} />
          <ColumnTitle label="Out /1M" />
        </>
      )}
    </div>
  )
}

function LoadingRows({ role, plain }: { role: Role['role']; plain: boolean }) {
  return Array.from({ length: 9 }, (_, index) => (
    <div
      key={index}
      className={cn(columns[plain ? 'plain' : role], 'min-h-12.5 items-center border-t px-3.5')}
      aria-hidden="true"
    >
      <Skeleton className="size-8" />
      <span className="grid gap-2">
        <Skeleton className="h-2.75" style={{ width: 96 + ((index * 37) % 70) }} />
        <Skeleton className="h-2.25" style={{ width: 130 + ((index * 53) % 80) }} />
      </span>
      {!plain && (
        <>
          {role === 'cleanup' && (
            <Skeleton className={cn('ml-auto h-2.5 w-10', columnWidth.context)} />
          )}
          <Skeleton className={cn('ml-auto h-2.5 w-13', columnWidth.released[role])} />
          <Skeleton className={cn('ml-auto h-2.5 w-10', columnWidth.month[role])} />
          <Skeleton className="ml-auto h-2.5 w-10" />
          {role === 'cleanup' && <Skeleton className="ml-auto h-2.5 w-10" />}
        </>
      )}
    </div>
  ))
}

/** A model id typed by hand, for a server without a list. */
function ManualModel({
  role,
  model,
  onChoose,
}: {
  role: Role['role']
  model: string
  onChoose: (model: CatalogModel) => void
}) {
  const [id, setId] = useState(model)

  return (
    <form
      className="flex w-full gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (id.trim()) onChoose(unlisted(id.trim()))
      }}
    >
      <Input
        aria-label="Model id"
        autoComplete="off"
        spellCheck={false}
        placeholder={roles[role].sampleId}
        value={id}
        onChange={(event) => setId(event.target.value)}
      />
      <Button type="submit" variant="secondary" disabled={!id.trim()}>
        Use model
      </Button>
    </form>
  )
}

/** The models of the key in use: search, filters, and the list to choose from. */
export function ModelPanel({
  role,
  source,
  list,
  usage,
  refresh,
  onChoose,
}: {
  role: Role
  source: ListSource
  list: ModelList
  usage: RoleUsage
  refresh: () => void
  onChoose: (model: CatalogModel) => void
}) {
  const { role: kind, config, pending } = role
  const plain = !providerInfo[source.provider].details
  const chosen = pending ? null : (config?.model ?? null)

  const [filter, setFilter] = useState<Filter>({
    query: '',
    labs: [],
    sort: kind === 'transcription' ? 'price' : 'lab',
  })

  const [liveOpen, setLiveOpen] = useState(false)

  // The lab in use comes first when the page opens, and stays there after a choice.
  const [firstLab] = useState(() => (chosen ? unlisted(chosen).by.id : null))
  const query = useDeferredValue(filter.query)
  const box = useRef<HTMLDivElement>(null)
  const choose = useRef(onChoose)

  useEffect(() => {
    choose.current = onChoose
  })

  const stableChoose = useCallback((model: CatalogModel) => choose.current(model), [])
  const models = list.status === 'ready' ? list.models : none

  const { usable, live } = useMemo(() => {
    const own = plain ? models : models.filter((model) => model.role === kind)

    return {
      usable: own.filter((model) => !model.realtime),
      live: own.filter((model) => model.realtime),
    }
  }, [models, kind, plain])

  const labs = useMemo(() => labsOf(usable), [usable])
  const tags = useMemo(() => tagsOf(kind, usable, usage), [kind, usable, usage])
  const pressed = filter.labs.filter((lab) => labs.some(({ id }) => id === lab))
  const { sort } = filter
  const pressedKey = pressed.join()

  const { groups, liveGroups } = useMemo(() => {
    const now = { query, labs: pressedKey ? pressedKey.split(',') : [], sort }
    const options = { role: kind, month: usage.month, firstLab, unknownRoles: plain }

    return {
      groups: arrange(usable, now, options),
      liveGroups: arrange(live, { ...now, sort: 'name' }, { ...options, unknownRoles: false }),
    }
  }, [usable, live, query, pressedKey, sort, kind, usage.month, firstLab, plain])

  const found = groups.flatMap((group) => group.models)
  const liveModels = liveGroups.flatMap((group) => group.models)
  const typed = typedId(query, [...usable, ...live])
  const filtered = Boolean(query.trim() || pressed.length)
  const tabStop = found.some(({ id }) => id === chosen) ? chosen : found[0]?.id

  const shown: Group[] =
    liveOpen && liveModels.length
      ? [
          ...groups,
          {
            id: 'live',
            label: 'Live only. OpenYap sends a finished recording, so it cannot use them',
            models: liveModels,
          },
        ]
      : groups

  const moving = shown
    .flatMap((group) => [`group:${group.id}`, ...group.models.map(({ id }) => id)])
    .slice(0, movingRows)

  const movingIds = new Set(moving)
  const flip = useFlip<HTMLDivElement>(moving.join(), 320)

  function clear() {
    setFilter({ ...filter, query: '', labs: [] })
  }

  const useTyped = typed && (
    <Button
      variant="secondary"
      size="sm"
      onClick={() => onChoose(unlisted(typed))}
    >{`Use “${typed}” as the id`}</Button>
  )

  return (
    <div ref={box}>
      <StickyBar className="mb-1 grid gap-2">
        <div className="flex gap-2">
          <InputGroup className="min-w-0 flex-1">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Search models"
              placeholder={plain ? 'Search or type a model id' : 'Search models'}
              value={filter.query}
              onChange={(event) => setFilter({ ...filter, query: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && filter.query) {
                  event.stopPropagation()
                  setFilter({ ...filter, query: '' })
                }

                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  box.current?.querySelector<HTMLElement>('[role=radio]:not(:disabled)')?.focus()
                }
              }}
            />
            {filter.query && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label="Clear search"
                  onClick={() => setFilter({ ...filter, query: '' })}
                >
                  <X />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
          <OptionSelect
            label="Sort by"
            className="w-37.5"
            align="end"
            options={sorts}
            value={sort}
            onValueChange={(next) => setFilter({ ...filter, sort: next })}
          />
        </div>
        {labs.length > 1 && (
          <LabFilter
            labs={labs}
            pressed={pressed}
            onChange={(next) => setFilter({ ...filter, labs: next })}
          />
        )}
      </StickyBar>
      <ItemGroup>
        {list.status === 'error' ? (
          <Empty key="error" className="animate-title">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Unplug />
              </EmptyMedia>
              <EmptyTitle>
                {source.key
                  ? `Could not list the models of ${source.key.name}`
                  : 'Could not list models'}
              </EmptyTitle>
              <EmptyDescription>
                {list.error}. Check the server, or type the model id.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <ManualModel role={kind} model={chosen ?? ''} onChoose={onChoose} />
              <Button variant="ghost" size="sm" disabled={list.retrying} onClick={refresh}>
                <RotateCw className={list.retrying ? 'animate-spin' : undefined} />
                Try again
              </Button>
            </EmptyContent>
          </Empty>
        ) : list.status === 'ready' && !shown.some((group) => group.models.length) ? (
          <Empty key="none" className="animate-title">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchX />
              </EmptyMedia>
              <EmptyTitle>
                {query.trim()
                  ? `No model matches “${query.trim()}”`
                  : usable.length
                    ? 'No model in these labs'
                    : 'This server lists no models'}
              </EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              {!usable.length && !query.trim() ? (
                <ManualModel role={kind} model={chosen ?? ''} onChoose={onChoose} />
              ) : (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {useTyped}
                  <Button variant={typed ? 'ghost' : 'secondary'} size="sm" onClick={clear}>
                    Clear filters
                  </Button>
                </div>
              )}
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <Titles
              role={kind}
              usage={usage}
              sort={sort}
              plain={plain}
              onSort={(next) => setFilter({ ...filter, sort: next })}
            >
              {list.status === 'loading' ? (
                <span className="text-shimmer">Loading models</span>
              ) : (
                <>
                  {found.length === usable.length
                    ? `${usable.length} models`
                    : `${found.length} of ${usable.length} models`}
                  {filtered && (
                    <Button variant="link" size="inline" onClick={clear}>
                      Clear filters
                    </Button>
                  )}
                  {plain && (
                    <span className="ml-auto font-medium whitespace-nowrap">
                      No prices from this server
                    </span>
                  )}
                </>
              )}
            </Titles>
            {list.status === 'loading' ? (
              <LoadingRows role={kind} plain={plain} />
            ) : (
              <ChoiceList
                ref={flip}
                aria-label={`${roles[kind].name} models`}
                className={cn('animate-crossfade', query !== filter.query && 'opacity-70')}
              >
                <ChoiceMarker variant="line" />
                {shown.map((group) => [
                  group.label && (
                    <div
                      key={`group:${group.id}`}
                      data-key={
                        movingIds.has(`group:${group.id}`) ? `group:${group.id}` : undefined
                      }
                      className="flex h-7.5 items-center justify-between gap-2 border-t bg-foreground/2.5 px-3.5 text-xs leading-4 text-muted-foreground"
                    >
                      <span className="truncate">{group.label}</span>
                      <span className="tabular-nums opacity-70">{group.models.length}</span>
                    </div>
                  ),
                  ...group.models.map((model) => (
                    <ModelRow
                      key={model.id}
                      role={kind}
                      model={model}
                      month={usage.month}
                      search={query}
                      checked={model.id === chosen}
                      tabStop={model.id === tabStop}
                      plain={plain}
                      tags={tags.get(model.id)}
                      speed={usage.speeds.get(model.id)}
                      moves={movingIds.has(model.id)}
                      onChoose={stableChoose}
                    />
                  )),
                ])}
              </ChoiceList>
            )}
          </>
        )}
      </ItemGroup>
      {(liveModels.length > 0 || (found.length > 0 && plain && typed)) && (
        <div className="flex justify-center gap-1.5 pt-2.5">
          {found.length > 0 && plain && useTyped}
          {liveModels.length > 0 && (
            <Button variant="ghost" size="xs" onClick={() => setLiveOpen(!liveOpen)}>
              {liveOpen ? <EyeOff /> : <Eye />}
              {liveOpen
                ? 'Hide live-only models'
                : `Show ${liveModels.length} live-only model${liveModels.length === 1 ? '' : 's'}`}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

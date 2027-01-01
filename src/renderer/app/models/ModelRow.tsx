import { memo } from 'react'
import { CircleDollarSign, History, Zap } from 'lucide-react'
import type { ReactElement, ReactNode } from 'react'
import { calendarDateFormat } from '@shared/lib/format'
import type { ModelRole } from '@shared/models'
import { Logo } from '@/components/logo'
import { Badge } from '@/components/ui/badge'
import { ChoiceCheck, ChoiceRow } from '@/components/ui/choice-list'
import { SearchMatch } from '@/components/ui/command'
import { ItemMedia } from '@/components/ui/item'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { CopyText } from '@/components/copy-text'
import type { CatalogModel } from './catalog'
import {
  columnMoney,
  contextSize,
  monthly,
  perMillion,
  perMinute,
  priceLine,
  seconds,
} from './pricing'
import type { RoleUsage, Tag } from './pricing'

// The columns of the rows and of their titles. They follow the width of the page.
export const columns: Record<ModelRole | 'plain', string> = {
  transcription:
    'grid gap-x-3 grid-cols-[32px_minmax(0,1fr)_80px_72px_84px_18px] @max-[620px]/page:grid-cols-[32px_minmax(0,1fr)_72px_84px_18px]',
  cleanup:
    'grid gap-x-3 grid-cols-[32px_minmax(0,1fr)_56px_80px_72px_64px_64px_18px] @max-[760px]/page:grid-cols-[32px_minmax(0,1fr)_72px_64px_64px_18px] @max-[620px]/page:grid-cols-[32px_minmax(0,1fr)_56px_60px_18px]',
  plain: 'grid gap-x-3 grid-cols-[32px_minmax(0,1fr)_18px]',
}

export const columnWidth = {
  context: '@max-[760px]/page:hidden',
  released: { transcription: '@max-[620px]/page:hidden', cleanup: '@max-[760px]/page:hidden' },
  month: { transcription: '', cleanup: '@max-[620px]/page:hidden' },
}

const releaseMonth = calendarDateFormat({ month: 'short', year: 'numeric' })

export function Cell({
  value,
  strong = false,
  className,
}: {
  value: ReactNode
  strong?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'text-right whitespace-nowrap tabular-nums',
        !strong && 'text-muted-foreground',
        value === null && 'text-muted-foreground/55',
        className,
      )}
    >
      {value ?? '—'}
    </span>
  )
}

function Hint({ text, children }: { text: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

function PriceCells({
  role,
  model,
  month,
}: {
  role: ModelRole
  model: CatalogModel
  month: RoleUsage['month']
}) {
  const cost = monthly(role, model.price, month)
  const { inputPerMillion: input, outputPerMillion: output, perMinute: minute } = model.price

  const released = (
    <Cell
      className={columnWidth.released[role]}
      value={model.releasedAt && releaseMonth(new Date(model.releasedAt))}
    />
  )

  const monthCell = (
    <Cell className={columnWidth.month[role]} value={cost === null ? null : columnMoney(cost)} />
  )

  if (role === 'transcription')
    return (
      <>
        {released}
        {monthCell}
        {minute === null && input !== null ? (
          <Hint text={`Billed by token: ${priceLine(role, model.price)}`}>
            <span className="relative text-right whitespace-nowrap tabular-nums">
              {perMillion(input)}
              <span className="text-muted-foreground"> /1M</span>
            </span>
          </Hint>
        ) : (
          <Cell strong value={minute === null ? null : perMinute(minute)} />
        )}
      </>
    )

  return (
    <>
      <Cell
        className={columnWidth.context}
        value={model.contextTokens && contextSize(model.contextTokens)}
      />
      {released}
      {monthCell}
      <Cell strong value={input === null ? null : perMillion(input)} />
      <Cell strong value={output === null ? null : perMillion(output)} />
    </>
  )
}

const tagIcons = { cheapest: CircleDollarSign, fastest: Zap }

export const ModelRow = memo(function ModelRow({
  role,
  model,
  month,
  search,
  checked,
  tabStop,
  plain,
  tags,
  speed,
  moves,
  onChoose,
}: {
  role: ModelRole
  model: CatalogModel
  month: RoleUsage['month']
  search: string
  checked: boolean
  tabStop: boolean
  /** The server lists only ids. */
  plain: boolean
  tags: readonly Tag[] | undefined
  speed: { count: number; ms: number } | undefined
  /** Moves when the order changes. Rows far down only appear. */
  moves: boolean
  onChoose: (model: CatalogModel) => void
}) {
  const unusable = model.realtime === 'only'
  const onlyId = model.label === model.id

  const copy = !unusable && (
    <span className="relative -my-0.5 opacity-0 transition-opacity duration-140 group-hover/choice:opacity-100 focus-within:opacity-100">
      <CopyText text={model.id} label={`Copy ${model.id}`} tabIndex={-1} />
    </span>
  )

  return (
    <ChoiceRow
      data-key={moves ? model.id : undefined}
      data-model={model.id}
      size={plain ? 'default' : 'lg'}
      className={columns[plain ? 'plain' : role]}
      checked={checked}
      disabled={unusable}
      tabStop={tabStop}
      label={`${model.label}, ${model.by.name}, ${priceLine(role, model.price)}`}
      onChoose={() => onChoose(model)}
    >
      <ItemMedia>
        <Logo id={model.by.id} className="size-4.25" />
      </ItemMedia>
      <span className="grid min-w-0">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn('truncate font-medium', onlyId && 'font-mono text-xs')}>
            <SearchMatch text={model.label} search={search} />
          </span>
          {unusable && <Badge variant="outline">Real-time only</Badge>}
          {model.realtime === 'also' && (
            <Hint text="Also takes live audio. OpenYap sends it a finished recording">
              <Badge variant="outline" className="relative">
                Real-time
              </Badge>
            </Hint>
          )}
          {tags?.map((tag) => {
            const Icon = tagIcons[tag.kind]

            return (
              <Hint key={tag.kind} text={tag.tip}>
                <Badge variant="secondary" className="relative">
                  <Icon />
                  {tag.label}
                </Badge>
              </Hint>
            )
          })}
          {speed && !unusable && !tags?.some((tag) => tag.kind === 'fastest') && (
            <Hint text={`Your median over ${speed.count} requests`}>
              <span className="relative inline-flex items-center gap-1 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
                <History className="size-2.75" aria-hidden="true" />
                {seconds(speed.ms)}
              </span>
            </Hint>
          )}
          {onlyId && copy}
        </span>
        {!onlyId && (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-mono text-[11.5px] leading-4 text-muted-foreground">
              <SearchMatch text={model.id} search={search} />
            </span>
            {copy}
          </span>
        )}
      </span>
      {!plain && <PriceCells role={role} model={model} month={month} />}
      <ChoiceCheck />
    </ChoiceRow>
  )
})

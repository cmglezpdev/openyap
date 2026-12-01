import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { AudioLines, ChevronRight, WandSparkles } from 'lucide-react'
import { toast } from 'sonner'
import { placeLabel } from '@/analytics/domain/rows'
import type { UsageRow } from '@/analytics/domain/rows'
import { exactTime, integer, latency, moneyExact } from '@/analytics/format'
import { modelName } from '@/analytics/models'
import { Logo } from '@/components/logo'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { CopyButton } from '@/components/ui/copy-button'
import { labOf } from '@/lib/logos'
import { cn } from '@/lib/utils'

function CopyText({
  text,
  label,
  size,
}: {
  text: string
  label: string
  size: 'icon-xs' | 'icon-2xs'
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return

    const timer = setTimeout(() => setCopied(false), 1400)

    return () => clearTimeout(timer)
  }, [copied])

  return (
    <CopyButton
      size={size}
      aria-label={copied ? 'Copied' : label}
      copied={copied}
      onClick={() => {
        navigator.clipboard
          .writeText(text)
          .then(() => setCopied(true))
          .catch(() => toast.error('Could not copy'))
      }}
    />
  )
}

function Fact({
  label,
  wide = false,
  children,
}: {
  label: string
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-full')}>
      <dt className="text-xs leading-4 text-muted-foreground">{label}</dt>
      <dd className="flex min-h-5 min-w-0 items-center gap-1 tabular-nums">{children}</dd>
    </div>
  )
}

const unknown = <span className="text-muted-foreground">Not recorded</span>

/** One request, and the other request of the same dictation. */
export function RequestDetail({
  row,
  other,
  onOther,
}: {
  row: UsageRow
  other: UsageRow | undefined
  onOther: (row: UsageRow) => void
}) {
  const raw = row.kind === 'transcription' && other?.kind === 'cleanup'
  const app = placeLabel('app', row)

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-start gap-x-6 gap-y-4 border-b px-4 pt-3.5 pb-4 @max-[640px]/table:grid-cols-1">
      <div className="grid min-w-0 gap-2">
        <Card size="sm" variant={raw ? 'raw' : 'default'}>
          <CardContent>
            <div
              className={cn(
                '-mt-1 -mr-1.5 mb-1 flex h-6 items-center justify-between text-xs',
                raw ? 'text-raw' : 'text-muted-foreground',
              )}
            >
              {raw
                ? 'Raw transcript, before cleanup'
                : row.kind === 'cleanup'
                  ? 'Cleaned text'
                  : 'Transcript'}
              {row.text && <CopyText text={row.text} label="Copy text" size="icon-xs" />}
            </div>
            <p data-testid="request-text" className="leading-5 break-words">
              {row.text || (
                <span className="text-muted-foreground">
                  The text was deleted with its dictation.
                </span>
              )}
            </p>
          </CardContent>
        </Card>
        {other && (
          <Button variant="value" size="lg" className="w-full" onClick={() => onOther(other)}>
            {other.kind === 'transcription' ? (
              <AudioLines className="size-3.5" />
            ) : (
              <WandSparkles className="size-3.5" />
            )}
            <span className="flex-1 truncate text-left">
              <span className="text-muted-foreground">Same dictation</span> {modelName(other.model)}
            </span>
            {other.elapsedMs !== null && (
              <span className="text-muted-foreground tabular-nums">{latency(other.elapsedMs)}</span>
            )}
            <ChevronRight />
          </Button>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-2.5">
        <Fact label="Model" wide>
          <Logo id={labOf(row.model).id} className="mr-1" />
          <span className="shrink-0">{modelName(row.model)}</span>
          <span className="ml-1 truncate text-muted-foreground">{row.model}</span>
        </Fact>
        <Fact label="Provider">
          {row.provider === 'gateway' ? 'Vercel AI Gateway' : 'OpenAI-compatible'}
        </Fact>
        <Fact label="Time">{exactTime(row.at)}</Fact>
        <Fact label="Pasted in">
          <span className="truncate">
            {row.target?.project ? `${app} / ${row.target.project}` : app}
          </span>
        </Fact>
        <Fact label="Cost">{row.costUsd === null ? unknown : moneyExact(row.costUsd)}</Fact>
        <Fact label="Latency">{row.elapsedMs === null ? unknown : latency(row.elapsedMs)}</Fact>
        {row.kind === 'transcription' && (
          <Fact label="Audio">
            {row.audioSeconds === null ? unknown : `${row.audioSeconds.toFixed(2)} s`}
          </Fact>
        )}
        <Fact label="Words">{row.words === null ? unknown : integer(row.words)}</Fact>
        {row.inputTokens !== null && row.outputTokens !== null && (
          <Fact label="Tokens in / out">
            {integer(row.inputTokens)} / {integer(row.outputTokens)}
          </Fact>
        )}
        {row.audioSeconds !== null && row.audioSeconds > 0 && row.words !== null && (
          <Fact label="Speed">
            {Math.round(row.words / (row.audioSeconds / 60))} words per minute
          </Fact>
        )}
        <Fact label="Request">#{row.id}</Fact>
        {row.sessionId && (
          <Fact label="Session">
            <span className="font-mono">{row.sessionId.slice(0, 8)}</span>
            <CopyText text={row.sessionId} label="Copy session" size="icon-2xs" />
          </Fact>
        )}
      </dl>
    </div>
  )
}

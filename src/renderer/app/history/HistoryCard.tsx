import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AudioLines,
  EllipsisVertical,
  FolderOpen,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { cn } from 'cn'
import { toast } from 'sonner'
import type { HistoryEntry } from '@shared/app-ipc'
import { settledStates } from '@shared/history'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { CardItem } from '@/components/ui/card'
import { CopyButton } from '@/components/ui/copy-button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuDescription,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { HistoryCardFrame, HistoryMetadata } from './CardParts'
import { exactDate, timeLabel } from './format'
import { Added, RawDiff, Removed } from './RawDiff'
import { wordDiff } from './word-diff'
import { useSaved } from '@/settings/use-saved'
import { historyAction } from './use-history'

type CardMode = { kind: 'clean'; expanded: boolean } | { kind: 'raw'; expanded: boolean }

type CardAction =
  | { kind: 'idle' }
  | { kind: 'running'; action: HistoryEntry['actions'][number] }
  | { kind: 'deleting' }

const revealLabel = () =>
  document.documentElement.dataset.platform === 'darwin'
    ? 'Reveal in Finder'
    : document.documentElement.dataset.platform === 'win32'
      ? 'Show in Explorer'
      : 'Show in file manager'

// Shown while the pointer, the focus or an open menu is on the card.
const revealed =
  'opacity-0 group-focus-within/card-item:opacity-100 group-hover/card-item:opacity-100 group-has-data-popup-open/card-item:opacity-100'

export function HistoryCard({
  entry,
  now,
  onDeleted,
}: {
  entry: HistoryEntry
  now: number
  onDeleted(): void
}) {
  const [mode, setMode] = useState<CardMode>({ kind: 'clean', expanded: false })
  const [action, setAction] = useState<CardAction>({ kind: 'idle' })
  const copied = useSaved(1500)
  const text = useRef<HTMLDivElement>(null)
  const [clamped, setClamped] = useState(false)
  const busy = entry.busy || action.kind === 'running' || !settledStates.includes(entry.state)
  const raw = mode.kind === 'raw' && entry.rawText !== null

  const diff = useMemo(
    () =>
      raw && entry.rawText !== null && entry.text !== null
        ? wordDiff(entry.rawText, entry.text)
        : null,
    [raw, entry.rawText, entry.text],
  )

  const hasFooter = [entry.words, entry.audioSeconds, entry.costUsd, entry.target].some(
    (value) => value !== null,
  )

  const label = busy
    ? (action.kind === 'running' && action.action === 'clean') || entry.state === 'cleaning'
      ? 'Cleaning up'
      : entry.state === 'ready'
        ? 'Waiting to paste'
        : entry.state === 'delivering'
          ? 'Pasting'
          : 'Transcribing'
    : entry.state === 'failed'
      ? 'Failed'
      : entry.state === 'recovered'
        ? 'Ready to copy'
        : entry.state === 'cancelled'
          ? 'Cancelled'
          : ''

  useEffect(() => {
    const element = text.current

    if (!element) return

    const measure = () => setClamped(element.scrollHeight > element.clientHeight + 1)
    const observer = new ResizeObserver(measure)

    observer.observe(element)
    measure()

    return () => observer.disconnect()
  }, [entry.text, raw, mode.expanded])

  async function run(value: HistoryEntry['actions'][number]) {
    copied.reset()
    setAction({ kind: 'running', action: value })
    await historyAction(() => window.openyapApp.runHistoryAction({ id: entry.id, action: value }))
    setAction({ kind: 'idle' })
  }

  async function copy() {
    if (await historyAction(() => window.openyapApp.copyHistoryText({ id: entry.id })))
      copied.ping()
  }

  async function remove() {
    copied.reset()
    setAction({ kind: 'deleting' })
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      await new Promise((resolve) => setTimeout(resolve, 220))

    // Main starts its own 5 seconds later than this, so Undo never outlives the commit.
    const undoUntil = performance.now() + 5000

    if (!(await historyAction(() => window.openyapApp.deleteHistoryEntry({ id: entry.id })))) {
      setAction({ kind: 'idle' })

      return
    }

    onDeleted()

    const undo = toast('Dictation deleted', {
      duration: Infinity,
      action: {
        label: 'Undo',
        onClick: () => {
          void historyAction(() => window.openyapApp.undoDeleteHistoryEntry({ id: entry.id })).then(
            (ok) => {
              if (ok) onDeleted()
            },
          )
        },
      },
    })

    setTimeout(() => toast.dismiss(undo), undoUntil - performance.now())
  }

  return (
    <CardItem data-history-id={entry.id} leaving={action.kind === 'deleting'} className="mb-2">
      <HistoryCardFrame
        raw={raw}
        busy={busy}
        top={
          <>
            <time
              className="shrink-0 whitespace-nowrap tabular-nums"
              dateTime={new Date(entry.startedAt).toISOString()}
            >
              {timeLabel(entry.startedAt, now)}
            </time>
            <span
              role="status"
              className={
                !busy && entry.state === 'failed'
                  ? 'sr-only'
                  : cn(
                      "shrink-0 whitespace-nowrap not-empty:before:mr-1.5 not-empty:before:content-['·'] empty:hidden",
                      busy && 'text-shimmer',
                    )
              }
            >
              {copied.visible ? 'Copied' : label}
            </span>
            <span
              className={`truncate tabular-nums before:mr-1.5 before:content-['·'] ${revealed} -translate-x-2 transition-[opacity,translate] duration-420 ease-smooth group-focus-within/card-item:translate-x-0 group-hover/card-item:translate-x-0 group-has-data-popup-open/card-item:translate-x-0`}
            >
              {exactDate(entry.startedAt)}
            </span>
          </>
        }
        actions={
          <div
            className={`absolute top-2 right-2 flex gap-0.5 rounded-md transition-opacity has-data-[copied=true]:opacity-100 [@media(hover:none)]:opacity-100 ${revealed} ${raw ? 'bg-raw-surface' : 'bg-surface'} ${busy ? 'invisible' : ''}`}
          >
            <CopyButton
              copied={copied.visible}
              disabled={busy || entry.text === null}
              onClick={() => {
                void copy()
              }}
            />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Dictation actions"
                    disabled={busy}
                  />
                }
              >
                <EllipsisVertical aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  disabled={!entry.actions.includes('transcribe')}
                  onClick={() => {
                    void run('transcribe')
                  }}
                >
                  <RotateCcw />
                  Re-transcribe
                  {!entry.hasAudio && (
                    <DropdownMenuDescription>No audio saved</DropdownMenuDescription>
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!entry.hasAudio}
                  onClick={() => {
                    void historyAction(() => window.openyapApp.revealHistoryAudio({ id: entry.id }))
                  }}
                >
                  <FolderOpen />
                  {revealLabel()}
                  {!entry.hasAudio && (
                    <DropdownMenuDescription>No audio saved</DropdownMenuDescription>
                  )}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    void remove()
                  }}
                >
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
        footer={
          hasFooter && (
            <>
              <HistoryMetadata entry={entry} />
              {entry.rawText !== null && (
                <ToggleGroup
                  aria-label="Text version"
                  variant="segmented"
                  size="xs"
                  className="ml-auto"
                  value={[raw ? 'raw' : 'clean']}
                  onValueChange={(values) => {
                    if (values[0] === 'raw' || values[0] === 'clean')
                      setMode({ kind: values[0], expanded: mode.expanded })
                  }}
                >
                  <ToggleGroupItem value="clean">Clean</ToggleGroupItem>
                  <ToggleGroupItem value="raw" tone="raw">
                    Raw transcript
                  </ToggleGroupItem>
                </ToggleGroup>
              )}
            </>
          )
        }
      >
        {entry.text !== null && (
          <div
            key={`${raw}-${entry.text}`}
            ref={text}
            className={cn(
              'animate-crossfade text-[14.5px]/[1.55] text-pretty wrap-anywhere whitespace-pre-wrap text-foreground transition-opacity duration-200',
              busy && 'opacity-38',
              !mode.expanded && 'line-clamp-4',
            )}
          >
            {raw && entry.rawText !== null ? (
              <RawDiff raw={entry.rawText} diff={diff} />
            ) : (
              entry.text
            )}
          </div>
        )}
        {entry.state === 'cancelled' && entry.text === null && !busy && (
          <p className="text-[14.5px]/[1.55] text-pretty text-muted-foreground">
            {entry.hasAudio
              ? 'You cancelled this dictation. Transcribe it if that was a mistake.'
              : 'You cancelled this dictation. Its audio is no longer saved.'}
          </p>
        )}
        {(clamped || mode.expanded) && (
          <Button
            variant="ghost"
            size="xs"
            className="mt-0.5 -ml-2"
            aria-expanded={mode.expanded}
            onClick={() => setMode({ ...mode, expanded: !mode.expanded })}
          >
            {mode.expanded ? 'Show less' : 'Expand text'}
          </Button>
        )}
        {diff?.kind === 'diff' && (
          <div className="mt-1.25 flex gap-2.5 text-xs">
            <Removed>removed</Removed>
            <Added>added</Added>
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden">
          {(entry.error || entry.cleanupError) && (
            <Alert variant="destructive" size="inline" role="note" className="min-w-40 flex-1">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>
                {entry.error}
                {entry.error && entry.cleanupError && <br />}
                {entry.cleanupError && `Cleanup failed: ${entry.cleanupError}`}
              </AlertDescription>
            </Alert>
          )}
          {entry.actions.some((value) => value !== 'transcribe') && (
            <div className="ml-auto flex gap-2">
              {entry.actions
                .filter((value) => value !== 'transcribe')
                .map((value) => (
                  <Button
                    key={value}
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      void run(value)
                    }}
                  >
                    {entry.state === 'cancelled' ? <AudioLines /> : <RotateCcw />}
                    {entry.state === 'cancelled'
                      ? 'Transcribe'
                      : value === 'retry'
                        ? 'Retry'
                        : 'Clean again'}
                  </Button>
                ))}
            </div>
          )}
        </div>
      </HistoryCardFrame>
    </CardItem>
  )
}

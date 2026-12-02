import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  Copy,
  EllipsisVertical,
  FolderOpen,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import type { HistoryEntry } from '@shared/app-ipc'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { HistoryCardFrame, HistoryMetadata } from './CardParts'
import { exactDate, timeLabel } from './format'
import { RawDiff } from './RawDiff'
import { historyAction } from './use-history'

type CardMode = { kind: 'clean'; expanded: boolean } | { kind: 'raw'; expanded: boolean }

type CardAction =
  | { kind: 'idle' }
  | { kind: 'copied' }
  | { kind: 'running'; action: HistoryEntry['actions'][number] }
  | { kind: 'deleting' }

const revealLabel = () =>
  document.documentElement.dataset.platform === 'darwin'
    ? 'Reveal in Finder'
    : document.documentElement.dataset.platform === 'win32'
      ? 'Show in Explorer'
      : 'Show in file manager'

const settled = new Set<HistoryEntry['state']>(['delivered', 'recovered', 'failed'])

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
  const [menu, setMenu] = useState(false)
  const text = useRef<HTMLDivElement>(null)
  const [clamped, setClamped] = useState(false)
  const busy = entry.busy || action.kind === 'running' || !settled.has(entry.state)
  const raw = mode.kind === 'raw' && entry.rawText !== null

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
        : ''

  useEffect(() => {
    if (action.kind !== 'copied') return

    const timer = setTimeout(() => setAction({ kind: 'idle' }), 1500)

    return () => clearTimeout(timer)
  }, [action])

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
    setAction({ kind: 'running', action: value })
    await historyAction(() => window.openyapApp.runHistoryAction({ id: entry.id, action: value }))
    setAction({ kind: 'idle' })
  }

  async function copy() {
    if (await historyAction(() => window.openyapApp.copyHistoryText({ id: entry.id })))
      setAction({ kind: 'copied' })
  }

  async function remove() {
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
    <li
      data-history-id={entry.id}
      data-deleting={action.kind === 'deleting'}
      data-menu={menu}
      className="history-row"
    >
      <HistoryCardFrame
        raw={raw}
        busy={busy}
        top={
          <>
            <time className="history-time" dateTime={new Date(entry.startedAt).toISOString()}>
              <span>{timeLabel(entry.startedAt, now)}</span>
              <span className="history-exact">{exactDate(entry.startedAt)}</span>
            </time>
            <span
              role="status"
              className={
                busy ? 'history-progress' : entry.state === 'failed' ? 'sr-only' : 'history-status'
              }
            >
              {action.kind === 'copied' ? 'Copied' : label}
            </span>
          </>
        }
        actions={
          <div className="history-actions" data-copied={action.kind === 'copied'}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Copy"
              className="history-copy"
              data-copied={action.kind === 'copied'}
              disabled={busy || entry.text === null}
              onClick={() => {
                void copy()
              }}
            >
              <Copy aria-hidden="true" />
              <Check aria-hidden="true" />
            </Button>
            <DropdownMenu open={menu} onOpenChange={setMenu}>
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
              <DropdownMenuContent align="end" className="history-menu">
                <DropdownMenuItem
                  disabled={!entry.actions.includes('transcribe')}
                  onClick={() => {
                    void run('transcribe')
                  }}
                >
                  <RotateCcw />
                  Re-transcribe
                  {!entry.hasAudio && <span className="history-menu-reason">No audio saved</span>}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!entry.hasAudio}
                  onClick={() => {
                    void historyAction(() => window.openyapApp.revealHistoryAudio({ id: entry.id }))
                  }}
                >
                  <FolderOpen />
                  {revealLabel()}
                  {!entry.hasAudio && <span className="history-menu-reason">No audio saved</span>}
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
                  className="history-segment"
                  value={[raw ? 'raw' : 'clean']}
                  onValueChange={(values) => {
                    if (values[0] === 'raw' || values[0] === 'clean')
                      setMode({ kind: values[0], expanded: mode.expanded })
                  }}
                >
                  <span className="history-segment-thumb" aria-hidden="true" />
                  <ToggleGroupItem value="clean">Clean</ToggleGroupItem>
                  <ToggleGroupItem value="raw">Raw transcript</ToggleGroupItem>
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
            className={`history-body history-text-enter ${mode.expanded ? '' : 'history-clamp'}`}
          >
            {raw && entry.rawText !== null ? (
              <RawDiff raw={entry.rawText} clean={entry.text} />
            ) : (
              entry.text
            )}
          </div>
        )}
        {(clamped || mode.expanded) && (
          <Button
            variant="ghost"
            size="sm"
            className="history-expand"
            aria-expanded={mode.expanded}
            onClick={() => setMode({ ...mode, expanded: !mode.expanded })}
          >
            {mode.expanded ? 'Show less' : 'Expand text'}
          </Button>
        )}
        {raw && (
          <div className="history-diff-legend">
            <del>removed</del>
            <ins>added</ins>
          </div>
        )}
        <div className="history-note">
          {(entry.error || entry.cleanupError) && (
            <div className="history-error">
              <AlertCircle aria-hidden="true" />
              <span>
                {entry.error}
                {entry.error && entry.cleanupError && <br />}
                {entry.cleanupError && `Cleanup failed: ${entry.cleanupError}`}
              </span>
            </div>
          )}
          {entry.actions.some((value) => value !== 'transcribe') && (
            <div className="history-retry">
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
                    <RotateCcw />
                    {value === 'retry' ? 'Retry' : 'Clean again'}
                  </Button>
                ))}
            </div>
          )}
        </div>
      </HistoryCardFrame>
    </li>
  )
}

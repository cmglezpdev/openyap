import { useEffect, useState } from 'react'
import type { HistoryEntry, Reply, RequestOutput } from '@shared/app-ipc'
import { Button } from './components/ui/button'

const actionLabels = { retry: 'Retry', clean: 'Clean again', transcribe: 'Transcribe again' }

const progress = {
  transcribing: 'Transcribing…',
  cleaning: 'Cleaning up…',
  ready: 'Waiting to paste…',
  delivering: 'Pasting…',
  delivered: 'Delivered',
  recovered: 'Ready to copy',
  failed: 'Failed',
}

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const [expanded, setExpanded] = useState(false)
  const [pending, setPending] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return

    const timer = setTimeout(() => {
      setCopied(false)
    }, 2000)

    return () => {
      clearTimeout(timer)
    }
  }, [copied])

  const [failure, setFailure] = useState({ row: '', text: '' })
  const row = JSON.stringify(entry)
  const error = failure.row === row ? failure.text : ''

  const processing =
    pending || entry.busy || !['delivered', 'recovered', 'failed'].includes(entry.state)

  async function attempt(send: () => Promise<Reply<undefined>>): Promise<boolean> {
    const setError = (text: string): void => {
      setFailure({ row, text })
    }

    setError('')

    try {
      const reply = await send()

      if (!reply.ok) setError(reply.error)

      return reply.ok
    } catch {
      setError('Could not complete this action')

      return false
    }
  }

  async function run(action: HistoryEntry['actions'][number]): Promise<void> {
    setPending(true)
    await attempt(() => window.openyapApp.runHistoryAction({ id: entry.id, action }))
    setPending(false)
  }

  async function copy(): Promise<void> {
    setCopied(false)
    if (await attempt(() => window.openyapApp.copyHistoryText({ id: entry.id }))) setCopied(true)
  }

  return (
    <li data-history-id={entry.id} className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <time dateTime={new Date(entry.startedAt).toISOString()}>
          {new Date(entry.startedAt).toLocaleString()}
        </time>
        <span role="status">
          {copied ? 'Copied' : entry.busy || pending ? 'Working…' : progress[entry.state]}
        </span>
      </div>
      {entry.text !== null && (
        <p className={`whitespace-pre-wrap break-words text-sm ${expanded ? '' : 'line-clamp-5'}`}>
          {entry.text}
        </p>
      )}
      {entry.text && (entry.text.length > 350 || entry.text.split('\n').length > 5) && (
        <Button
          variant="link"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded)
          }}
        >
          {expanded ? 'Show less' : 'Expand text'}
        </Button>
      )}
      {entry.target && (
        <div className="text-xs text-muted-foreground">
          <p>
            {entry.target.appName}
            {entry.target.project && ` · ${entry.target.project}`}
          </p>
          <p className="break-all">{entry.target.bundleId}</p>
        </div>
      )}
      {entry.error !== null && (
        <p className="break-words text-sm text-destructive">{entry.error}</p>
      )}
      {entry.cleanupError !== null && (
        <p className="break-words text-sm text-destructive">Cleanup failed: {entry.cleanupError}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={processing || entry.text === null}
          onClick={() => {
            void copy()
          }}
        >
          Copy
        </Button>
        {entry.actions.map((action) => (
          <Button
            key={action}
            variant="secondary"
            disabled={processing}
            onClick={() => {
              void run(action)
            }}
          >
            {actionLabels[action]}
          </Button>
        ))}
      </div>
      {entry.actions.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Updates this entry without pasting. Use Copy to take the text.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </li>
  )
}

export function HistoryPage() {
  const [{ entries, more, warning }, setHistory] = useState<RequestOutput<'listHistory'>>({
    entries: [],
    total: 0,
    more: false,
    warning: null,
  })

  const [limit, setLimit] = useState(50)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let version = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    async function refresh(ticket: number): Promise<void> {
      try {
        const reply = await window.openyapApp.listHistory({
          limit,
          search: '',
          apps: [],
          projects: [],
        })

        if (!active || ticket !== version) return
        if (reply.ok) {
          setHistory(reply.value)
          setLoaded(true)
          setError('')
        } else setError(reply.error)
      } catch {
        if (active && ticket === version) setError('Could not load history')
      }
    }

    const off = window.openyapApp.onHistoryChanged(() => {
      const ticket = ++version

      clearTimeout(timer)
      if (!document.hidden)
        timer = setTimeout(() => {
          void refresh(ticket)
        }, 30)
    })

    const visible = (): void => {
      if (!document.hidden) void refresh(++version)
    }

    document.addEventListener('visibilitychange', visible)
    void refresh(version)

    return () => {
      active = false
      off()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [limit])

  return (
    <main className="space-y-5 p-8">
      <h1 className="text-2xl font-semibold">History</h1>
      <p className="text-sm text-muted-foreground">Your latest dictations, newest first.</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {warning && (
        <p role="alert" className="text-sm text-destructive">
          {warning}
        </p>
      )}
      {!loaded && !error && <p role="status">Loading history…</p>}
      {loaded && !entries.length && (
        <p className="text-sm text-muted-foreground">
          No dictations yet. Start a recording from the pill or tray.
        </p>
      )}
      <ul aria-label="Dictations" className="space-y-4">
        {entries.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} />
        ))}
      </ul>
      {more && (
        <Button
          variant="secondary"
          onClick={() => {
            setLimit(limit + 50)
          }}
        >
          Show more
        </Button>
      )}
    </main>
  )
}

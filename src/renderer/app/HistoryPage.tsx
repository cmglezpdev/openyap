import { useEffect, useState } from 'react'
import type { HistoryEntry } from '../../shared/app-ipc'
import { Button } from './components/ui/button'

const actionLabels = { retry: 'Retry', paste: 'Paste again', clean: 'Clean again', transcribe: 'Transcribe again' }
const progress = { transcribing: 'Transcribing…', cleaning: 'Cleaning up…', ready: 'Waiting to paste…', delivering: 'Pasting…', delivered: 'Delivered', failed: 'Failed' }

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const [expanded, setExpanded] = useState(false)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState({ row: '', text: '' })
  const row = JSON.stringify(entry)
  const error = failure.row === row ? failure.text : ''
  const processing = pending || entry.busy || !['delivered', 'failed'].includes(entry.state)
  async function run(action: HistoryEntry['actions'][number] | 'copy'): Promise<void> {
    const setError = (text: string): void => { setFailure({ row, text }) }
    setPending(true)
    setError('')
    try {
      const reply = action === 'copy' ? await window.openyapApp.copyHistoryText({ id: entry.id }) : await window.openyapApp.runHistoryAction({ id: entry.id, action })
      if (!reply.ok) setError(reply.error)
    } catch { setError('Could not complete this action') } finally { setPending(false) }
  }
  return <li data-history-id={entry.id} className="space-y-3 rounded-lg border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <time dateTime={new Date(entry.startedAt).toISOString()}>{new Date(entry.startedAt).toLocaleString()}</time>
      <span role="status">{entry.busy || pending ? 'Working…' : progress[entry.state]}</span>
    </div>
    {entry.text !== null && <p className={`whitespace-pre-wrap break-words text-sm ${expanded ? '' : 'line-clamp-5'}`}>{entry.text}</p>}
    {entry.text && (entry.text.length > 350 || entry.text.split('\n').length > 5) && <Button variant="link" aria-expanded={expanded} onClick={() => { setExpanded(!expanded) }}>{expanded ? 'Show less' : 'Expand text'}</Button>}
    {entry.target && <div className="text-xs text-muted-foreground"><p>{entry.target.appName}{entry.target.project && ` · ${entry.target.project}`}</p><p className="break-all">{entry.target.bundleId}</p></div>}
    {entry.error !== null && <p role="alert" className="break-words text-sm text-destructive">{entry.error}</p>}
    {entry.cleanupError !== null && <p role="alert" className="break-words text-sm text-destructive">Cleanup failed: {entry.cleanupError}</p>}
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" disabled={processing || entry.text === null} onClick={() => { void run('copy') }}>Copy</Button>
      {entry.actions.map(action => <Button key={action} variant="secondary" disabled={processing} onClick={() => { void run(action) }}>{actionLabels[action]}</Button>)}
    </div>
    {entry.actions.some(action => action === 'retry' || action === 'paste') && <p className="text-xs text-muted-foreground">Pastes into the app you were using before OpenYap.</p>}
    {entry.actions.some(action => action === 'clean' || action === 'transcribe') && <p className="text-xs text-muted-foreground">Updates this history entry without pasting again.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </li>
}

export function HistoryPage() {
  const [entries, setEntries] = useState<HistoryEntry[]>([])
  const [limit, setLimit] = useState(50)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    let version = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    async function refresh(ticket: number): Promise<void> {
      try {
        const reply = await window.openyapApp.listHistory({ limit })
        if (!active || ticket !== version) return
        if (reply.ok) { setEntries(reply.value); setLoaded(true); setError('') } else setError(reply.error)
      } catch { if (active && ticket === version) setError('Could not load history') }
    }
    const off = window.openyapApp.onHistoryChanged(() => {
      const ticket = ++version
      clearTimeout(timer)
      timer = setTimeout(() => { void refresh(ticket) }, 30)
    })
    void refresh(version)
    return () => { active = false; off(); clearTimeout(timer) }
  }, [limit])
  return <main className="space-y-5 p-8">
    <h1 className="text-2xl font-semibold">History</h1>
    <p className="text-sm text-muted-foreground">Your latest dictations, newest first.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!loaded && !error && <p role="status">Loading history…</p>}
    {loaded && !entries.length && <p className="text-sm text-muted-foreground">No dictations yet. Start a recording from the pill or tray.</p>}
    <ul aria-label="Dictations" className="space-y-4">{entries.map(entry => <HistoryRow key={entry.id} entry={entry} />)}</ul>
    {entries.length >= limit && <Button variant="secondary" onClick={() => { setLimit(limit + 50) }}>Show more</Button>}
  </main>
}

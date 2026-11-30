import { useEffect, useState } from 'react'
import { Button } from './components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card'
import { appPage } from '../../shared/app-ipc'
import type { AppEventPayload } from '../../shared/app-ipc'
import { HistoryPage } from './HistoryPage'
import { DictionaryPage } from './DictionaryPage'
import { PromptPage } from './PromptPage'
import { SettingsPage } from './settings/SettingsPage'

export function App() {
  const [accessibility, setAccessibility] = useState<'granted' | 'denied' | null>(null)
  const [page, setPage] = useState<AppEventPayload<'navigate'> | null>(null)
  const [visited, setVisited] = useState<Set<AppEventPayload<'navigate'>>>(new Set())
  useEffect(() => {
    let active = true
    const navigate = (value: AppEventPayload<'navigate'>): void => {
      history.replaceState(null, '', `#${value}`)
      setPage(value)
      setVisited(previous => new Set([...previous, value]))
      void window.openyapApp.suspendHotkeys({ suspended: false })
      window.dispatchEvent(new Event('blur'))
    }
    const refresh = (): void => { const parsed = appPage.safeParse(location.hash.slice(1)); if (parsed.success) navigate(parsed.data) }
    const off = window.openyapApp.onNavigate(navigate)
    window.addEventListener('hashchange', refresh)
    const parsed = appPage.safeParse(location.hash.slice(1))
    if (parsed.success) navigate(parsed.data)
    else void window.openyapApp.getSettings().then(reply => { if (active) navigate(reply.ok && reply.value.models.transcription ? 'history' : 'settings') }).catch(() => { if (active) navigate('settings') })
    return () => { active = false; off(); window.removeEventListener('hashchange', refresh) }
  }, [])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function refresh(): Promise<void> {
      try {
        const reply = await window.openyapApp.getAccessibility()
        if (!active) return
        if (reply.ok) setAccessibility(reply.value)
        else setError(reply.error)
      } catch { if (active) setError('Could not check Accessibility permission') }
    }
    void refresh()
    const timer = setInterval(() => { void refresh() }, 500)
    return () => { active = false; clearInterval(timer) }
  }, [])
  if (accessibility === 'granted') return <div className="flex h-screen bg-background">
    <nav aria-label="Main" className="w-40 shrink-0 border-r p-4 pt-9">
      {(['history', 'dictionary', 'prompt', 'settings'] as const).map(value => <a key={value} href={`#${value}`} aria-current={page === value ? 'page' : undefined} className={`mb-1 block rounded-md px-3 py-2 text-sm capitalize ${page === value ? 'bg-muted font-medium' : 'text-muted-foreground hover:text-foreground'}`}>{value.charAt(0).toUpperCase() + value.slice(1)}</a>)}
    </nav>
    <div className="min-w-0 flex-1 overflow-y-auto">
      {visited.has('settings') && <div hidden={page !== 'settings'}><SettingsPage /></div>}
      {visited.has('dictionary') && <div hidden={page !== 'dictionary'}><DictionaryPage /></div>}
      {visited.has('prompt') && <div hidden={page !== 'prompt'}><PromptPage /></div>}
      {visited.has('history') && <div hidden={page !== 'history'}><HistoryPage /></div>}
    </div>
  </div>
  return <main className="flex min-h-screen items-center justify-center bg-background p-8">
    <Card className="w-full max-w-lg">
      <CardHeader><CardTitle>Let OpenYap paste where you type</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">OpenYap needs Accessibility permission to paste your dictated words into the focused app and read its window title to identify the project.</p>
        <p className="text-sm text-muted-foreground">Allow OpenYap in System Settings → Privacy &amp; Security → Accessibility. Settings will appear here automatically when permission is granted.</p>
        <Button disabled={accessibility === null} onClick={() => {
          void window.openyapApp.requestAccessibility().then(reply => { if (!reply.ok) setError(reply.error) }).catch(() => { setError('Could not request Accessibility permission') })
        }}>Allow Accessibility</Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  </main>
}

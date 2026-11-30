import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from './components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card'
import { appPage } from '@shared/app-ipc'
import type { AppEventPayload } from '@shared/app-ipc'
import { AnalyticsPage } from '@/analytics/AnalyticsPage'
import { HistoryPage } from './HistoryPage'
import { DictionaryPage } from './DictionaryPage'
import { PromptPage } from './PromptPage'
import { SettingsPage } from './settings/SettingsPage'

export function App() {
  const [accessibility, setAccessibility] = useState<'granted' | 'denied' | null>(null)
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [granted, setGranted] = useState(false)
  const [page, setPage] = useState<AppEventPayload<'navigate'> | null>(null)
  const [visited, setVisited] = useState<Set<AppEventPayload<'navigate'>>>(new Set())
  const links = useRef<Partial<Record<AppEventPayload<'navigate'>, HTMLAnchorElement | null>>>({})
  const [marker, setMarker] = useState<{ top: number; height: number } | null>(null)
  const showPages = granted || configured

  // One marker slides to the active link. It is placed from the link, so the sidebar can change.
  useLayoutEffect(() => {
    const link = showPages && page ? links.current[page] : null

    if (link) setMarker({ top: link.offsetTop, height: link.offsetHeight })
  }, [page, showPages])

  useEffect(() => {
    let active = true

    const navigate = (value: AppEventPayload<'navigate'>): void => {
      location.hash = value
    }

    const refresh = (): void => {
      const parsed = appPage.safeParse(location.hash.slice(1))

      if (!parsed.success) return

      setPage(parsed.data)
      setVisited((previous) => new Set([...previous, parsed.data]))
    }

    const off = window.openyapApp.onNavigate(navigate)

    window.addEventListener('hashchange', refresh)
    if (appPage.safeParse(location.hash.slice(1)).success) refresh()

    void window.openyapApp
      .getSettings()
      .then((reply) => reply.ok && reply.value.models.transcription !== null)
      .catch(() => false)
      .then((configured) => {
        if (!active) return

        setConfigured(configured)
        if (!appPage.safeParse(location.hash.slice(1)).success)
          navigate(configured ? 'history' : 'settings')
      })

    return () => {
      active = false
      off()
      window.removeEventListener('hashchange', refresh)
    }
  }, [])

  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    async function refresh(): Promise<void> {
      if (document.hidden) return

      try {
        const reply = await window.openyapApp.getAccessibility()

        if (!active) return
        if (reply.ok) {
          setAccessibility(reply.value)
          if (reply.value === 'granted') setGranted(true)
        } else setError(reply.error)
      } catch {
        if (active) setError('Could not check Accessibility permission')
      }
    }

    void refresh()

    const timer = setInterval(() => {
      void refresh()
    }, 500)

    const visible = (): void => {
      void refresh()
    }

    document.addEventListener('visibilitychange', visible)

    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])

  function requestAccessibility(): void {
    void window.openyapApp
      .requestAccessibility()
      .then((reply) => {
        if (!reply.ok) setError(reply.error)
      })
      .catch(() => {
        setError('Could not request Accessibility permission')
      })
  }

  const alert = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  )

  // Losing the permission later must not take history or an unsaved draft away.
  if (showPages)
    return (
      <div className="flex h-screen bg-background">
        <nav aria-label="Main" className="relative w-40 shrink-0 border-r p-4 pt-9">
          {marker && (
            <span
              aria-hidden="true"
              className="nav-marker absolute inset-x-4 top-0 rounded-md bg-muted"
              style={{ height: marker.height, transform: `translateY(${marker.top}px)` }}
            />
          )}
          {(['history', 'analytics', 'dictionary', 'prompt', 'settings'] as const).map((value) => (
            <a
              key={value}
              ref={(element) => {
                links.current[value] = element
              }}
              href={`#${value}`}
              aria-current={page === value ? 'page' : undefined}
              className={`relative mb-1 block rounded-md px-3 py-2 text-sm capitalize ${page === value ? 'font-medium' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {value.charAt(0).toUpperCase() + value.slice(1)}
            </a>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          {(accessibility === 'denied' || alert) && (
            <div className="space-y-2 border-b p-4">
              {accessibility === 'denied' && (
                <div role="status" className="flex items-center justify-between gap-4 text-sm">
                  <p>
                    OpenYap cannot paste without Accessibility permission. Your dictations stay in
                    History, where you can copy them.
                  </p>
                  <Button variant="secondary" onClick={requestAccessibility}>
                    Allow Accessibility
                  </Button>
                </div>
              )}
              {alert}
            </div>
          )}
          {visited.has('settings') && (
            <div hidden={page !== 'settings'} className="page-enter min-h-0 flex-1 overflow-y-auto">
              <SettingsPage />
            </div>
          )}
          {visited.has('dictionary') && (
            <div
              hidden={page !== 'dictionary'}
              className="page-enter min-h-0 flex-1 overflow-y-auto"
            >
              <DictionaryPage />
            </div>
          )}
          {visited.has('prompt') && (
            <div hidden={page !== 'prompt'} className="page-enter min-h-0 flex-1 overflow-y-auto">
              <PromptPage />
            </div>
          )}
          {visited.has('analytics') && (
            <div
              hidden={page !== 'analytics'}
              className="page-enter min-h-0 flex-1 overflow-y-auto"
            >
              <AnalyticsPage />
            </div>
          )}
          {visited.has('history') && (
            <div hidden={page !== 'history'} className="page-enter min-h-0 flex-1 overflow-y-auto">
              <HistoryPage />
            </div>
          )}
        </div>
      </div>
    )

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-8">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>Let OpenYap paste where you type</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="text-sm text-muted-foreground">
            OpenYap needs Accessibility permission to paste your dictated words into the focused app
            and read its window title to identify the project.
          </p>
          <p className="text-sm text-muted-foreground">
            Allow OpenYap in System Settings → Privacy &amp; Security → Accessibility. This window
            continues automatically when permission is granted.
          </p>
          <Button disabled={accessibility === null} onClick={requestAccessibility}>
            Allow Accessibility
          </Button>
          {alert}
        </CardContent>
      </Card>
    </main>
  )
}

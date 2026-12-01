import { useEffect, useState } from 'react'
import { Shell } from './Shell'
import { Alert, AlertAction, AlertDescription } from './components/ui/alert'
import { Button } from './components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card'
import { appPage } from '@shared/app-ipc'
import type { AppEventPayload } from '@shared/app-ipc'
import { AnalyticsPage } from '@/analytics/AnalyticsPage'
import { HistoryPage } from './history/HistoryPage'
import { DictionaryPage } from './DictionaryPage'
import { PromptPage } from './PromptPage'
import { SettingsPage } from './settings/SettingsPage'

export function App() {
  const [accessibility, setAccessibility] = useState<'granted' | 'denied' | null>(null)
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [granted, setGranted] = useState(false)
  const [page, setPage] = useState<AppEventPayload<'navigate'> | null>(null)
  const [visited, setVisited] = useState<Set<AppEventPayload<'navigate'>>>(new Set())
  const showPages = granted || configured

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
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )

  // Losing the permission later must not take history or an unsaved draft away.
  if (showPages)
    return (
      <Shell page={page}>
        {(accessibility === 'denied' || alert) && (
          <div className="space-y-2 px-6 pt-2">
            {accessibility === 'denied' && (
              <Alert role="status">
                <AlertDescription>
                  OpenYap cannot paste without Accessibility permission. Your dictations stay in
                  History, where you can copy them.
                </AlertDescription>
                <AlertAction>
                  <Button variant="secondary" onClick={requestAccessibility}>
                    Allow Accessibility
                  </Button>
                </AlertAction>
              </Alert>
            )}
            {alert}
          </div>
        )}
        {visited.has('settings') && (
          <div hidden={page !== 'settings'} className="page-enter shell-page">
            <SettingsPage />
          </div>
        )}
        {visited.has('dictionary') && (
          <div hidden={page !== 'dictionary'} className="page-enter shell-page">
            <DictionaryPage />
          </div>
        )}
        {visited.has('prompt') && (
          <div hidden={page !== 'prompt'} className="page-enter shell-page">
            <PromptPage />
          </div>
        )}
        {visited.has('analytics') && (
          <div hidden={page !== 'analytics'} className="page-enter shell-page">
            <AnalyticsPage />
          </div>
        )}
        {visited.has('history') && (
          <div hidden={page !== 'history'} className="page-enter shell-page">
            <HistoryPage active={page === 'history'} />
          </div>
        )}
      </Shell>
    )

  return (
    <main className="onboarding flex min-h-screen items-center justify-center p-8">
      <div className="window-drag" aria-hidden="true" />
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

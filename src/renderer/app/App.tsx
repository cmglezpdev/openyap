import { useEffect, useState } from 'react'
import type { ComponentType } from 'react'
import { Shell } from './Shell'
import { Page } from './components/page'
import { Alert, AlertAction, AlertDescription } from './components/ui/alert'
import { Button } from './components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card'
import { appPage } from '@shared/app-ipc'
import type { AppEventPayload } from '@shared/app-ipc'
import { closePopups } from '@/lib/close-popups'
import { AnalyticsPage } from '@/analytics/AnalyticsPage'
import { DictionaryPage } from './dictionary/DictionaryPage'
import { HistoryPage } from './history/HistoryPage'
import { CleanupPage } from './models/CleanupPage'
import { KeysPage } from './models/KeysPage'
import { SpeechPage } from './models/SpeechPage'
import { useSettings } from './settings-context'
import { SettingsPage } from './settings/SettingsPage'

type AppPage = AppEventPayload<'navigate'>

const pages: Record<AppPage, ComponentType> = {
  history: HistoryPage,
  analytics: AnalyticsPage,
  dictionary: DictionaryPage,
  speech: SpeechPage,
  cleanup: CleanupPage,
  keys: KeysPage,
  settings: SettingsPage,
}

const hashPage = () => appPage.safeParse(location.hash.slice(1)).data ?? null

export function App() {
  const { settings, error: settingsError } = useSettings()
  const [accessibility, setAccessibility] = useState<'granted' | 'denied' | null>(null)
  // The first answer stays, so clearing the model later does not bring onboarding back.
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [granted, setGranted] = useState(false)
  const [page, setPage] = useState(hashPage)
  const [visited, setVisited] = useState<Set<AppPage>>(new Set())
  const showPages = granted || configured

  if (configured === null && (settings || settingsError))
    setConfigured(settings ? settings.models.transcription !== null : false)
  if (page && !visited.has(page)) setVisited(new Set([...visited, page]))

  useEffect(() => {
    const refresh = (): void => {
      const next = hashPage()

      if (!next) return

      closePopups()
      setPage(next)
    }

    const off = window.openyapApp.onNavigate((value) => {
      location.hash = value
    })

    window.addEventListener('hashchange', refresh)

    return () => {
      off()
      window.removeEventListener('hashchange', refresh)
    }
  }, [])

  useEffect(() => {
    if (configured !== null && !hashPage()) location.hash = configured ? 'history' : 'speech'
  }, [configured])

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

  const problem = error || settingsError

  const alert = problem && (
    <Alert variant="destructive">
      <AlertDescription>{problem}</AlertDescription>
    </Alert>
  )

  // Losing the permission later must not take history or an unsaved draft away.
  if (showPages)
    return (
      <Shell page={page}>
        {(accessibility === 'denied' || alert) && (
          <div className="space-y-2 px-(--gutter) pt-1 pb-2">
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
        {appPage.options.map((name) => {
          const Content = pages[name]

          return (
            visited.has(name) && (
              <Page key={name} active={page === name}>
                <Content />
              </Page>
            )
          )
        })}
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

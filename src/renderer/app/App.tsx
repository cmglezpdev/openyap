import { useEffect, useState } from 'react'
import type { ComponentType } from 'react'
import { Shell } from './Shell'
import { AboutPage } from './about/AboutPage'
import { Page } from './components/page'
import { Alert, AlertAction, AlertDescription } from './components/ui/alert'
import { Button } from './components/ui/button'
import { Toaster } from './components/ui/sonner'
import { Onboarding } from './onboarding/Onboarding'
import { usePermissions } from './onboarding/use-permissions'
import { appPage } from '@shared/app-ipc'
import type { AppEventPayload } from '@shared/app-ipc'
import { closePopups } from '@/lib/close-popups'
import { AnalyticsPage } from '@/analytics/AnalyticsPage'
import { DictionaryPage } from './dictionary/DictionaryPage'
import { HistoryPage } from './history/HistoryPage'
import { CleanupPage } from './models/CleanupPage'
import { KeysPage } from './models/KeysPage'
import { SpeechPage } from './models/SpeechPage'
import { useSettings } from './settings/settings-context'
import { SettingsPage } from './settings/SettingsPage'

type AppPage = AppEventPayload<'navigate'>

const pages: Record<Exclude<AppPage, 'settings'>, ComponentType> = {
  history: HistoryPage,
  analytics: AnalyticsPage,
  dictionary: DictionaryPage,
  speech: SpeechPage,
  cleanup: CleanupPage,
  keys: KeysPage,
  about: AboutPage,
}

const hashPage = () => appPage.safeParse(location.hash.slice(1)).data ?? null

export function App() {
  const { settings, error: settingsError } = useSettings()
  const permissions = usePermissions()
  const { accessibility, requestAccessibility, error } = permissions
  // The first answer stays, so clearing the model later does not bring onboarding back.
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [finished, setFinished] = useState(false)
  const [requestedPage, setPage] = useState(hashPage)
  const [visited, setVisited] = useState<Set<AppPage>>(new Set())
  const showPages = finished || configured
  const page = requestedPage ?? (showPages ? 'history' : null)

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

  const problem = error || settingsError

  const alert = problem && (
    <Alert variant="destructive">
      <AlertDescription>{problem}</AlertDescription>
    </Alert>
  )

  // Losing the permission later must not take history or an unsaved draft away.
  const content = showPages ? (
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
        const Content = name === 'settings' ? null : pages[name]

        return (
          visited.has(name) && (
            <Page key={name} active={page === name} sizeContainer={name === 'dictionary'}>
              {Content ? <Content /> : <SettingsPage accessibility={accessibility} />}
            </Page>
          )
        )
      })}
    </Shell>
  ) : settings ? (
    <Onboarding
      settings={settings}
      permissions={permissions}
      onFinish={() => {
        location.hash = 'history'
        setFinished(true)
      }}
    />
  ) : (
    <main>{alert}</main>
  )

  // Setup keeps Continue and Skip at the bottom right, where a toast would take their clicks.
  return (
    <>
      {content}
      <Toaster offset={showPages ? undefined : { bottom: 96 }} />
    </>
  )
}

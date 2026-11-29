import { useEffect, useState } from 'react'
import { Button } from './components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card'
import { SettingsPage } from './settings/SettingsPage'

export function App() {
  const [accessibility, setAccessibility] = useState<'granted' | 'denied' | null>(null)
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
  if (accessibility === 'granted') return <SettingsPage />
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

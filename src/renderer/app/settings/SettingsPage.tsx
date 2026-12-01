import { useEffect, useState } from 'react'
import type { SettingsView } from '@shared/app-ipc'
import { HotkeyCard } from './HotkeyCard'
import { ModelCard } from './ModelCard'
import { ProjectsCard } from './ProjectsCard'
import { AppearanceCard } from './AppearanceCard'
import { SoundCard } from './SoundCard'

export function SettingsPage() {
  const [settings, setSettings] = useState<SettingsView | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    void window.openyapApp
      .getSettings()
      .then((reply) => {
        if (reply.ok) setSettings(reply.value)
        else setError(reply.error)
      })
      .catch(() => {
        setError('Could not load settings')
      })
  }, [])

  return (
    <main className="px-6 pb-7 pt-2">
      <p className="mt-2 mb-6 text-sm text-muted-foreground">
        Choose a model for transcription and a model to clean up your words.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {settings && (
        <div className="grid gap-5 md:grid-cols-2">
          <AppearanceCard value={settings.theme} onSaved={setSettings} />
          {(['transcription', 'cleanup'] as const).map((role) => (
            <ModelCard
              key={role}
              role={role}
              config={settings.models[role]}
              keys={settings.keys}
              onSaved={setSettings}
              onKeyAdded={(key) => {
                setSettings((current) => current && { ...current, keys: [...current.keys, key] })
              }}
            />
          ))}
          <ProjectsCard rules={settings.projectRules} onSaved={setSettings} />
          <HotkeyCard hotkeys={settings.hotkeys} onSaved={setSettings} />
          <SoundCard
            sound={settings.recordingSound}
            pauseMedia={settings.pauseMedia}
            onSaved={setSettings}
          />
        </div>
      )}
      <p className="mt-5 text-xs text-muted-foreground">
        API keys are encrypted with macOS Keychain. Dictated text is pasted into the focused app.
        Your clipboard is restored afterward.
      </p>
    </main>
  )
}

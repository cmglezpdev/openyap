import { useState } from 'react'
import { toast } from 'sonner'
import { theme } from '@shared/settings'
import type { SettingsView } from '@shared/app-ipc'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useSettings } from '@/settings-context'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export function AppearanceCard({ value }: { value: SettingsView['theme'] }) {
  const settings = useSettings()
  const [saving, setSaving] = useState(false)

  async function save(values: string[]) {
    const parsed = theme.safeParse(values[0])

    if (!parsed.success || parsed.data === value) return

    setSaving(true)

    const reply = await settings.save(
      () => window.openyapApp.saveTheme({ theme: parsed.data }),
      'Could not save appearance',
    )

    if (reply.ok) document.documentElement.dataset.theme = reply.value.theme
    else toast.error(reply.error)

    setSaving(false)
  }

  return (
    <Card aria-label="Appearance">
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
      </CardHeader>
      <CardContent>
        <ToggleGroup
          aria-label="Background theme"
          value={[value]}
          disabled={saving}
          onValueChange={(values) => {
            void save(values)
          }}
          variant="outline"
          size="tile"
          className="grid w-full grid-cols-3 gap-3"
        >
          {theme.options.map((name) => (
            <ToggleGroupItem
              key={name}
              value={name}
              aria-label={name.charAt(0).toUpperCase() + name.slice(1)}
            >
              <span className="theme-preview" data-theme={name} aria-hidden="true">
                <span />
                <i />
              </span>
              <span className="capitalize">{name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="mt-3 text-xs text-muted-foreground">
          Choose the background behind your workspace.
        </p>
      </CardContent>
    </Card>
  )
}

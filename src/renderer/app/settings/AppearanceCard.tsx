import { useState } from 'react'
import { toast } from 'sonner'
import { theme } from '@shared/settings'
import type { SettingsView } from '@shared/app-ipc'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export function AppearanceCard({
  value,
  onSaved,
}: {
  value: SettingsView['theme']
  onSaved(settings: SettingsView): void
}) {
  const [saving, setSaving] = useState(false)

  async function save(values: string[]) {
    const parsed = theme.safeParse(values[0])

    if (!parsed.success || parsed.data === value) return

    setSaving(true)

    try {
      const reply = await window.openyapApp.saveTheme({ theme: parsed.data })

      if (!reply.ok) {
        toast.error(reply.error)

        return
      }

      document.documentElement.dataset.theme = reply.value.theme
      onSaved(reply.value)
    } catch {
      toast.error('Could not save appearance')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card aria-label="Appearance" className="md:col-span-2">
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

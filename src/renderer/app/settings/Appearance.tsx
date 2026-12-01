import { useState } from 'react'
import { toast } from 'sonner'
import { theme } from '@shared/settings'
import type { SettingsView } from '@shared/app-ipc'
import { ItemGroup } from '@/components/ui/item'
import { RadioGroup } from '@/components/ui/radio-group'
import {
  Saved,
  SelectionCheck,
  SettingsRow,
  SettingsSection,
  ThemeOption,
} from '@/components/ui/settings'
import { useSettings } from '@/settings-context'
import { useSaved } from './use-saved'

function MiniWindow({ name }: { name: SettingsView['theme'] }) {
  return (
    <span
      data-theme={name}
      aria-hidden="true"
      className="relative block h-20.25 w-27 overflow-hidden rounded-[9px] border [background:var(--window-texture),var(--window-background)] shadow-sm transition-transform duration-300 ease-spring group-hover/theme:-translate-y-0.5"
    >
      <span className="absolute top-2 left-2 flex gap-0.5">
        {[0, 1, 2].map((n) => (
          <i
            key={n}
            className={`size-1 rounded-full ${['bg-(--preview-close)', 'bg-(--preview-minimize)', 'bg-(--preview-maximize)'][n]}`}
          />
        ))}
      </span>
      <span className="absolute top-5 left-2 grid w-4.5 gap-1.25">
        {[0, 1, 2, 3].map((n) => (
          <i key={n} className="h-0.75 rounded-full bg-(--preview-line)" />
        ))}
      </span>
      <span className="absolute inset-y-1.25 right-1.25 left-8 rounded-md border bg-card p-1.75 shadow-sm">
        <b className="block h-1 w-5.5 rounded-full bg-foreground/60" />
        <span className="mt-1.5 grid gap-1">
          {[88, 72, 64].map((width, n) => (
            <span key={n} className="grid gap-0.5 rounded-[3px] border bg-surface p-0.75">
              <i
                className="h-0.5 rounded-full bg-(--preview-line)"
                style={{ width: `${width}%` }}
              />
              {n < 2 && <i className="h-0.5 w-1/2 rounded-full bg-(--preview-line) opacity-60" />}
            </span>
          ))}
        </span>
      </span>
    </span>
  )
}

export function Appearance({ value }: { value: SettingsView['theme'] }) {
  const settings = useSettings()
  const [saving, setSaving] = useState(false)
  const saved = useSaved()

  async function save(value: unknown) {
    const parsed = theme.safeParse(value)

    if (!parsed.success) return

    setSaving(true)

    const reply = await settings.save(
      () => window.openyapApp.saveTheme({ theme: parsed.data }),
      'Could not save appearance',
    )

    if (reply.ok) {
      document.documentElement.dataset.theme = reply.value.theme
      saved.ping()
    } else toast.error(reply.error)

    setSaving(false)
  }

  return (
    <SettingsSection title="Appearance">
      <ItemGroup>
        <SettingsRow
          title="Theme"
          saved={<Saved visible={saved.visible} />}
          control={
            <RadioGroup
              aria-label="Theme"
              value={value}
              disabled={saving}
              onValueChange={(v) => {
                if (v !== value) void save(v)
              }}
              className="relative grid grid-cols-3 gap-4 py-1.5"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1.5 left-0 h-20.25 w-27 rounded-[9px] ring-2 ring-primary ring-offset-2 ring-offset-card transition-transform duration-300 ease-smooth"
                style={{ transform: `translateX(${theme.options.indexOf(value) * 124}px)` }}
              />
              {theme.options.map((name) => (
                <ThemeOption
                  key={name}
                  value={name}
                  aria-label={name[0]?.toUpperCase() + name.slice(1)}
                >
                  <span className="relative block">
                    <MiniWindow name={name} />
                    <span className="absolute right-1.25 bottom-1.25">
                      <SelectionCheck checked={name === value} />
                    </span>
                  </span>
                  <span className="mt-2.5 block text-xs capitalize text-muted-foreground group-data-checked/theme:text-foreground">
                    {name}
                  </span>
                </ThemeOption>
              ))}
            </RadioGroup>
          }
        />
      </ItemGroup>
    </SettingsSection>
  )
}

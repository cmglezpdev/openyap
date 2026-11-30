import { useEffect, useEffectEvent, useState } from 'react'
import type { SettingsView } from '@shared/app-ipc'
import { formatShortcut, shortcutFromKeyboard } from '@shared/hotkeys'
import type { HotkeyAction, Hotkeys, Shortcut } from '@shared/hotkeys'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

const rows: { action: HotkeyAction; title: string; hint: string }[] = [
  { action: 'toggle', title: 'Toggle', hint: 'Press once to start recording and again to stop.' },
  {
    action: 'hold',
    title: 'Hold',
    hint: 'Record while you hold it. A tap shorter than 200 ms is ignored.',
  },
]

type LayoutMap = ReadonlyMap<string, string>
type KeyboardApi = { keyboard?: { getLayoutMap(): Promise<LayoutMap> } }

export function HotkeyCard({
  hotkeys,
  onSaved,
}: {
  hotkeys: Hotkeys
  onSaved(settings: SettingsView): void
}) {
  const [recording, setRecording] = useState<HotkeyAction | null>(null)
  const [layout, setLayout] = useState<LayoutMap>(new Map())
  const [message, setMessage] = useState<{ action: HotkeyAction; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void (navigator as Navigator & KeyboardApi).keyboard
      ?.getLayoutMap()
      .then(setLayout)
      .catch(() => {})
  }, [])

  async function suspend(suspended: boolean): Promise<void> {
    try {
      await window.openyapApp.suspendHotkeys({ suspended })
    } catch {
      /* the main process resumes when this window blurs */
    }
  }

  const save = useEffectEvent(
    async (action: HotkeyAction, shortcut: Shortcut | null): Promise<void> => {
      setBusy(true)

      try {
        const reply = await window.openyapApp.saveHotkeys({
          hotkeys: { ...hotkeys, [action]: shortcut },
        })

        if (reply.ok) {
          onSaved(reply.value)
          setMessage(null)
        } else setMessage({ action, text: reply.error })
      } catch {
        setMessage({ action, text: 'Could not save the shortcut' })
      } finally {
        setBusy(false)
      }
    },
  )

  async function startRecording(action: HotkeyAction): Promise<void> {
    setMessage(null)
    await suspend(true)
    setRecording(action)
  }

  useEffect(() => {
    if (!recording) return

    const action = recording
    let lone: string | null = null

    function listen(event: KeyboardEvent): void {
      event.preventDefault()
      event.stopPropagation()

      if (
        event.type === 'keydown' &&
        event.code === 'Escape' &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        !event.metaKey
      ) {
        setRecording(null)

        return
      }

      const step = shortcutFromKeyboard(
        {
          type: event.type === 'keyup' ? 'keyup' : 'keydown',
          code: event.code,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          metaKey: event.metaKey,
        },
        lone,
      )

      lone = step.lone
      if (!step.result) return
      if (!step.result.ok) {
        setMessage({ action, text: step.result.error })

        return
      }

      void save(action, step.result.shortcut)
      setRecording(null)
    }

    const stop = (): void => {
      setRecording(null)
    }

    window.addEventListener('keydown', listen, true)
    window.addEventListener('keyup', listen, true)
    window.addEventListener('blur', stop)
    window.addEventListener('hashchange', stop)

    return () => {
      window.removeEventListener('keydown', listen, true)
      window.removeEventListener('keyup', listen, true)
      window.removeEventListener('blur', stop)
      window.removeEventListener('hashchange', stop)
      void suspend(false)
    }
  }, [recording])

  return (
    <Card aria-label="Hotkeys" className="md:col-span-2">
      <CardHeader>
        <CardTitle>Hotkeys</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5">
        {rows.map(({ action, title, hint }) => {
          const shortcut = hotkeys[action]
          const listening = recording === action

          return (
            <div key={action} role="group" aria-label={title} className="grid gap-2">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="text-xs text-muted-foreground">{hint}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    data-testid={`${action}-shortcut`}
                    className="min-w-28 rounded-md border bg-muted px-2.5 py-1 text-center text-sm font-medium"
                  >
                    {listening
                      ? 'Press keys…'
                      : shortcut
                        ? formatShortcut(shortcut, layout)
                        : 'Not set'}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy || (recording !== null && !listening)}
                    onClick={() => {
                      if (listening) setRecording(null)
                      else void startRecording(action)
                    }}
                  >
                    {listening ? 'Cancel' : 'Record'}
                  </Button>
                  {shortcut && !listening && (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busy || recording !== null}
                      onClick={() => {
                        void save(action, null)
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>
              {listening && (
                <p role="status" className="text-xs text-muted-foreground">
                  Press the shortcut, or Escape to cancel. Release a modifier on its own to use it
                  alone.
                </p>
              )}
              {message?.action === action && (
                <p role="alert" className="text-xs text-destructive">
                  {message.text}
                </p>
              )}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

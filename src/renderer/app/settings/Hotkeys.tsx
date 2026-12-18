import { useEffect, useEffectEvent, useState } from 'react'
import { RotateCcwIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import {
  defaultHotkeys,
  formatShortcut,
  keyTable,
  hotkeyConflict,
  shortcutFromKeyboard,
  hotkeyAccepts,
} from '@shared/hotkeys'
import type { HotkeyAction, Hotkeys as HotkeyValues, Shortcut } from '@shared/hotkeys'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { ItemDescription, ItemGroup } from '@/components/ui/item'
import { Alert, AlertDescription, AlertAction } from '@/components/ui/alert'
import { Collapse } from '@/components/motion'
import type { Permissions } from '@/onboarding/use-permissions'
import {
  KeyCap,
  Saved,
  SettingsRow,
  SettingsSection,
  ShortcutButton,
} from '@/components/ui/settings'
import { useSettings } from '@/settings/settings-context'
import { useSaved } from './use-saved'

const shortcutPrompt =
  'Press the shortcut, or Escape to cancel. Release a modifier on its own to use it alone.'

const chordPrompt = 'Press a key with at least one modifier, or Escape to cancel.'

const rows: Record<HotkeyAction, { title: string; hint: string; prompt: string }> = {
  toggle: {
    title: 'Toggle',
    hint: 'Press once to start recording and again to stop.',
    prompt: shortcutPrompt,
  },
  hold: {
    title: 'Hold',
    hint: 'Record while you hold it. A tap shorter than 200 ms is ignored.',
    prompt: shortcutPrompt,
  },
  pasteLast: {
    title: 'Paste last',
    hint: 'Paste your last dictation again into the focused app.',
    prompt: chordPrompt,
  },
  cancel: {
    title: 'Cancel',
    hint: 'Discard the recording without pasting. Works only while recording.',
    prompt: 'Press a key with optional modifiers. Escape records Escape. Click the X to cancel.',
  },
  openHistory: {
    title: 'Open History',
    hint: 'Bring the OpenYap window forward on History.',
    prompt: chordPrompt,
  },
  openAnalytics: {
    title: 'Open Analytics',
    hint: 'Bring the OpenYap window forward on Analytics.',
    prompt: chordPrompt,
  },
  openDictionary: {
    title: 'Open Dictionary',
    hint: 'Bring the OpenYap window forward on Dictionary.',
    prompt: chordPrompt,
  },
  openSettings: {
    title: 'Open Settings',
    hint: 'Bring the OpenYap window forward on Settings.',
    prompt: chordPrompt,
  },
}

const hotkeyRows = Object.keys(rows)
  .filter((action): action is HotkeyAction => Object.hasOwn(rows, action))
  .map((action) => ({ action, ...rows[action] }))

type LayoutMap = ReadonlyMap<string, string>
type KeyboardApi = { keyboard?: { getLayoutMap(): Promise<LayoutMap> } }

async function suspend(suspended: boolean) {
  try {
    await window.openyapApp.suspendHotkeys({ suspended })
  } catch {
    /* Main also resumes hotkeys when this window blurs. */
  }
}

export function Hotkeys({
  hotkeys,
  accessibility,
}: { hotkeys: HotkeyValues } & Pick<Permissions, 'accessibility'>) {
  const settings = useSettings()
  const [recording, setRecording] = useState<HotkeyAction | null>(null)
  const [layout, setLayout] = useState<LayoutMap>(new Map())
  const [held, setHeld] = useState<string[]>([])
  const [message, setMessage] = useState<{ action: HotkeyAction; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [clash, setClash] = useState<{ action: HotkeyAction; shortcut: Shortcut } | null>(null)
  const saved = useSaved()
  const [savedAction, setSavedAction] = useState<HotkeyAction | 'all'>('all')

  useEffect(() => {
    void (navigator as Navigator & KeyboardApi).keyboard
      ?.getLayoutMap()
      .then(setLayout)
      .catch(() => {})
  }, [])

  async function write(next: HotkeyValues, action: HotkeyAction | 'all') {
    setBusy(true)

    const reply = await settings.save(
      () => window.openyapApp.saveHotkeys({ hotkeys: next }),
      'Could not save the shortcut',
    )

    if (reply.ok) {
      setMessage(null)
      setClash(null)
      setSavedAction(action)
      saved.ping()
    } else toast.error(reply.error)

    setBusy(false)
  }

  const save = useEffectEvent(async (action: HotkeyAction, shortcut: Shortcut) => {
    const next = { ...hotkeys, [action]: shortcut }
    const conflict = hotkeyConflict(next)

    if (conflict) {
      setMessage({ action, text: conflict })

      setClash(
        (action === 'toggle' || action === 'hold') &&
          !hotkeyConflict({ ...next, [action === 'toggle' ? 'hold' : 'toggle']: null })
          ? { action, shortcut }
          : null,
      )

      return
    }

    await write(next, action)
  })

  async function startRecording(action: HotkeyAction) {
    setMessage(null)
    setClash(null)
    setHeld([])
    await suspend(true)
    setRecording(action)
  }

  useEffect(() => {
    if (!recording) return

    const action = recording
    let lone: string | null = null
    const down = new Set<string>()

    function listen(event: KeyboardEvent) {
      event.preventDefault()
      event.stopPropagation()

      if (
        action !== 'cancel' &&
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
      if (event.type === 'keydown') down.add(event.code)
      else down.delete(event.code)

      setHeld(
        [...down].map((code) => keyTable.find((key) => key.code === code)?.label ?? event.key),
      )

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
        hotkeyAccepts[action],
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

    const stop = () => setRecording(null)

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

  const isDefault = JSON.stringify(hotkeys) === JSON.stringify(defaultHotkeys)

  return (
    <SettingsSection title="Hotkeys">
      {accessibility === 'denied' && (
        <Alert>
          <AlertDescription>Hotkeys and pasting need Accessibility permission.</AlertDescription>
          <AlertAction>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void window.openyapApp.requestAccessibility()
              }}
            >
              Allow Accessibility
            </Button>
          </AlertAction>
        </Alert>
      )}
      <ItemGroup>
        {hotkeyRows.map(({ action, title, hint, prompt }) => {
          const shortcut = hotkeys[action]
          const listening = recording === action
          const text = shortcut ? formatShortcut(shortcut, layout) : 'Not set'
          const caps = listening ? held : shortcut ? text.split(' + ') : []

          return (
            <SettingsRow
              key={action}
              title={title}
              description={hint}
              saved={
                <Saved
                  visible={saved.visible && (savedAction === action || savedAction === 'all')}
                />
              }
              control={
                <>
                  <ShortcutButton
                    listening={listening}
                    data-testid={`${action}-shortcut`}
                    data-listening={listening || undefined}
                    aria-label={listening ? `Recording ${title}` : `${title}: ${text}. Change`}
                    disabled={busy || (recording !== null && !listening)}
                    onBlur={() => {
                      if (listening) setRecording(null)
                    }}
                    onClick={() => {
                      if (listening) setRecording(null)
                      else void startRecording(action)
                    }}
                  >
                    {caps.length ? (
                      caps.map((cap, i) => (
                        <KeyCap key={`${cap}-${i}`} down={listening}>
                          <span aria-hidden="true">
                            {cap.includes('Option')
                              ? '⌥'
                              : cap.includes('Control')
                                ? '⌃'
                                : cap.includes('Shift')
                                  ? '⇧'
                                  : cap.includes('Command')
                                    ? '⌘'
                                    : ''}
                          </span>
                          {cap}
                        </KeyCap>
                      ))
                    ) : (
                      <span className={listening ? 'text-shimmer' : undefined}>
                        {listening ? 'Press keys' : 'Not set'}
                      </span>
                    )}
                  </ShortcutButton>
                  {(shortcut || listening) && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={listening ? 'Cancel recording' : `Clear ${title}`}
                      disabled={busy || (recording !== null && !listening)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        if (listening) setRecording(null)
                        else void write({ ...hotkeys, [action]: null }, action)
                      }}
                    >
                      <XIcon />
                    </Button>
                  )}
                </>
              }
            >
              {listening && !message ? (
                <p role="status">{prompt}</p>
              ) : message?.action === action ? (
                <div className="flex flex-wrap items-center gap-2">
                  <FieldError>{message.text}</FieldError>
                  {clash?.action === action && (
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        void write(
                          {
                            ...hotkeys,
                            [action]: clash.shortcut,
                            [action === 'toggle' ? 'hold' : 'toggle']: null,
                          },
                          action,
                        )
                      }}
                    >
                      Use {formatShortcut(clash.shortcut, layout)} for {title}
                    </Button>
                  )}
                </div>
              ) : null}
            </SettingsRow>
          )
        })}
      </ItemGroup>
      <ItemDescription>
        Saved chords work in every app and take over those keys elsewhere. Try Control + Option with
        a letter, such as Control + Option + H.
      </ItemDescription>
      <Collapse open={!isDefault}>
        <div className="mt-2 -ml-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || recording !== null}
            onClick={() => {
              void write(defaultHotkeys, 'all')
            }}
          >
            <RotateCcwIcon />
            Reset to defaults
          </Button>
        </div>
      </Collapse>
    </SettingsSection>
  )
}

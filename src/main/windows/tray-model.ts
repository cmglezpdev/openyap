import { keyTable } from '@shared/hotkeys'
import type { Hotkeys, Modifier, Shortcut } from '@shared/hotkeys'
import type { Session } from '@shared/session'
import { presentationOf } from '@shared/pill'

const acceleratorModifiers: Record<Modifier, string> = {
  control: 'Control',
  option: 'Alt',
  shift: 'Shift',
  command: 'Command',
}

const acceleratorKeys: Record<string, string> = {
  Equal: '=',
  Minus: '-',
  BracketRight: ']',
  BracketLeft: '[',
  Quote: "'",
  Semicolon: ';',
  Backslash: '\\',
  Comma: ',',
  Slash: '/',
  Period: '.',
  Backquote: '`',
  Enter: 'Return',
  Tab: 'Tab',
  Space: 'Space',
  Backspace: 'Backspace',
  Escape: 'Escape',
  Delete: 'Delete',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ArrowDown: 'Down',
  ArrowUp: 'Up',
  NumpadDecimal: 'numdec',
  NumpadMultiply: 'nummult',
  NumpadAdd: 'numadd',
  NumpadDivide: 'numdiv',
  NumpadSubtract: 'numsub',
}

export function acceleratorOf(shortcut: Shortcut | null): string | undefined {
  if (shortcut?.kind !== 'chord') return undefined

  const key = keyTable.find((key) => key.keyCode === shortcut.keyCode)

  if (!key || key.modifier) return undefined

  const name = /^Key[A-Z]$/.test(key.code)
    ? key.code.slice(3)
    : /^Digit[0-9]$/.test(key.code)
      ? key.code.slice(5)
      : /^F[0-9]+$/.test(key.code)
        ? key.code
        : /^Numpad[0-9]$/.test(key.code)
          ? `num${key.code.slice(6)}`
          : acceleratorKeys[key.code]

  return name
    ? [...shortcut.modifiers.map((modifier) => acceleratorModifiers[modifier]), name].join('+')
    : undefined
}

type TrayItem = { id: string; label: string; enabled: boolean; accelerator?: string }

export function trayModel(sessions: readonly Session[], hotkeys: Hotkeys): TrayItem[][] {
  const presentation = presentationOf(sessions)

  return [
    [
      {
        id: 'toggle',
        label: presentation.kind === 'recording' ? 'Stop Dictation' : 'Start Dictation',
        enabled: true,
        accelerator: acceleratorOf(hotkeys.toggle),
      },
      ...(presentation.kind === 'idle'
        ? []
        : [
            {
              id: 'status',
              label: presentation.kind === 'recording' ? 'Recording…' : `${presentation.label}…`,
              enabled: false,
            },
          ]),
    ],
    [
      {
        id: 'analytics',
        label: 'Analytics',
        enabled: true,
        accelerator: acceleratorOf(hotkeys.openAnalytics),
      },
      {
        id: 'history',
        label: 'History',
        enabled: true,
        accelerator: acceleratorOf(hotkeys.openHistory),
      },
      {
        id: 'dictionary',
        label: 'Dictionary',
        enabled: true,
        accelerator: acceleratorOf(hotkeys.openDictionary),
      },
      {
        id: 'settings',
        label: 'Settings…',
        enabled: true,
        accelerator: acceleratorOf(hotkeys.openSettings),
      },
    ],
    [
      { id: 'about', label: 'About OpenYap', enabled: true },
      { id: 'quit', label: 'Quit OpenYap', enabled: true },
    ],
  ]
}

import { z } from 'zod'

export const modifierNames = ['control', 'option', 'shift', 'command'] as const
export type Modifier = (typeof modifierNames)[number]

export type Shortcut =
  { kind: 'chord'; keyCode: number; modifiers: Modifier[] } | { kind: 'modifier'; keyCode: number }

export type CancelShortcut = { kind: 'chord'; keyCode: number; modifiers: Modifier[] }

export const hotkeyActions = [
  'toggle',
  'hold',
  'cancel',
  'pasteLast',
  'openHistory',
  'openAnalytics',
  'openDictionary',
  'openSettings',
] as const

export type HotkeyAction = (typeof hotkeyActions)[number]

export type Hotkeys = {
  [Action in HotkeyAction]: (Action extends 'toggle' | 'hold' ? Shortcut : CancelShortcut) | null
}

export const holdCancelMs = 200
export type HotkeyEvent = { action: HotkeyAction; phase: 'down' | 'up' | 'cancel'; at: number }

type Key = { code: string; keyCode: number; label: string; modifier?: Modifier }

const letters = Object.entries({
  A: 0,
  S: 1,
  D: 2,
  F: 3,
  H: 4,
  G: 5,
  Z: 6,
  X: 7,
  C: 8,
  V: 9,
  B: 11,
  Q: 12,
  W: 13,
  E: 14,
  R: 15,
  Y: 16,
  T: 17,
  O: 31,
  U: 32,
  I: 34,
  P: 35,
  L: 37,
  J: 38,
  K: 40,
  N: 45,
  M: 46,
})

const digits = Object.entries({
  1: 18,
  2: 19,
  3: 20,
  4: 21,
  5: 23,
  6: 22,
  7: 26,
  8: 28,
  9: 25,
  0: 29,
})

const functionKeys = [
  122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90,
]

const numpad = Object.entries({
  Numpad0: 82,
  Numpad1: 83,
  Numpad2: 84,
  Numpad3: 85,
  Numpad4: 86,
  Numpad5: 87,
  Numpad6: 88,
  Numpad7: 89,
  Numpad8: 91,
  Numpad9: 92,
})

const modifierKeys = [
  ['ControlLeft', 59, 'Left Control', 'control'],
  ['ControlRight', 62, 'Right Control', 'control'],
  ['AltLeft', 58, 'Left Option', 'option'],
  ['AltRight', 61, 'Right Option', 'option'],
  ['ShiftLeft', 56, 'Left Shift', 'shift'],
  ['ShiftRight', 60, 'Right Shift', 'shift'],
  ['MetaLeft', 55, 'Left Command', 'command'],
  ['MetaRight', 54, 'Right Command', 'command'],
] as const

// Virtual key codes are physical positions on an ANSI keyboard. A layout changes what the key types, not its code.
export const keyTable: readonly Key[] = [
  ...letters.map(([letter, keyCode]): Key => ({ code: `Key${letter}`, keyCode, label: letter })),
  ...digits.map(([digit, keyCode]): Key => ({ code: `Digit${digit}`, keyCode, label: digit })),
  ...functionKeys.map((keyCode, index): Key => ({
    code: `F${index + 1}`,
    keyCode,
    label: `F${index + 1}`,
  })),
  ...numpad.map(([code, keyCode]): Key => ({ code, keyCode, label: `Numpad ${code.slice(6)}` })),
  ...modifierKeys.map(([code, keyCode, label, modifier]): Key => ({
    code,
    keyCode,
    label,
    modifier,
  })),
  { code: 'Equal', keyCode: 24, label: '=' },
  { code: 'Minus', keyCode: 27, label: '-' },
  { code: 'BracketRight', keyCode: 30, label: ']' },
  { code: 'BracketLeft', keyCode: 33, label: '[' },
  { code: 'Quote', keyCode: 39, label: "'" },
  { code: 'Semicolon', keyCode: 41, label: ';' },
  { code: 'Backslash', keyCode: 42, label: '\\' },
  { code: 'Comma', keyCode: 43, label: ',' },
  { code: 'Slash', keyCode: 44, label: '/' },
  { code: 'Period', keyCode: 47, label: '.' },
  { code: 'Backquote', keyCode: 50, label: '`' },
  { code: 'IntlBackslash', keyCode: 10, label: '§' },
  { code: 'Enter', keyCode: 36, label: 'Return' },
  { code: 'Tab', keyCode: 48, label: 'Tab' },
  { code: 'Space', keyCode: 49, label: 'Space' },
  { code: 'Backspace', keyCode: 51, label: 'Delete' },
  { code: 'Escape', keyCode: 53, label: 'Escape' },
  { code: 'Delete', keyCode: 117, label: 'Forward Delete' },
  { code: 'Home', keyCode: 115, label: 'Home' },
  { code: 'End', keyCode: 119, label: 'End' },
  { code: 'PageUp', keyCode: 116, label: 'Page Up' },
  { code: 'PageDown', keyCode: 121, label: 'Page Down' },
  { code: 'ArrowLeft', keyCode: 123, label: 'Left Arrow' },
  { code: 'ArrowRight', keyCode: 124, label: 'Right Arrow' },
  { code: 'ArrowDown', keyCode: 125, label: 'Down Arrow' },
  { code: 'ArrowUp', keyCode: 126, label: 'Up Arrow' },
  { code: 'NumpadDecimal', keyCode: 65, label: 'Numpad .' },
  { code: 'NumpadMultiply', keyCode: 67, label: 'Numpad *' },
  { code: 'NumpadAdd', keyCode: 69, label: 'Numpad +' },
  { code: 'NumpadDivide', keyCode: 75, label: 'Numpad /' },
  { code: 'NumpadEnter', keyCode: 76, label: 'Numpad Enter' },
  { code: 'NumpadSubtract', keyCode: 78, label: 'Numpad -' },
  { code: 'NumpadEqual', keyCode: 81, label: 'Numpad =' },
]

const byCode = new Map(keyTable.map((key) => [key.code, key]))
const byKeyCode = new Map(keyTable.map((key) => [key.keyCode, key]))

const modifierLabel: Record<Modifier, string> = {
  control: 'Control',
  option: 'Option',
  shift: 'Shift',
  command: 'Command',
}

const sortedUnique = (modifiers: Modifier[]): boolean =>
  modifiers.every(
    (modifier, index) =>
      index === 0 ||
      modifierNames.indexOf(modifiers[index - 1] ?? modifier) < modifierNames.indexOf(modifier),
  )

const chordSchema = (minModifiers: number) =>
  z
    .object({
      kind: z.literal('chord'),
      keyCode: z
        .number()
        .int()
        .refine(
          (keyCode) => byKeyCode.get(keyCode)?.modifier === undefined && byKeyCode.has(keyCode),
          'Unknown key',
        ),
      modifiers: z
        .array(z.enum(modifierNames))
        .min(minModifiers)
        .refine(sortedUnique, 'Modifiers must be sorted and unique'),
    })
    .strict()

export const cancelShortcutSchema = chordSchema(0) satisfies z.ZodType<CancelShortcut>

export const shortcutSchema = z.discriminatedUnion('kind', [
  chordSchema(1),
  z
    .object({
      kind: z.literal('modifier'),
      keyCode: z
        .number()
        .int()
        .refine((keyCode) => byKeyCode.get(keyCode)?.modifier !== undefined, 'Not a modifier key'),
    })
    .strict(),
]) satisfies z.ZodType<Shortcut>

// Not Control+D (ends terminal input) or Command+D (browser bookmark): a global shortcut there breaks those apps.
export const defaultHotkeys: Hotkeys = {
  toggle: { kind: 'chord', keyCode: 2, modifiers: ['option'] },
  hold: { kind: 'modifier', keyCode: 61 },
  cancel: { kind: 'chord', keyCode: 53, modifiers: [] },
  pasteLast: { kind: 'chord', keyCode: 9, modifiers: ['control', 'option'] },
  openHistory: null,
  openAnalytics: null,
  openDictionary: null,
  openSettings: null,
}

export const hotkeysSchema = z
  .object({
    toggle: shortcutSchema.nullable(),
    hold: shortcutSchema.nullable(),
    cancel: cancelShortcutSchema.nullable().default(defaultHotkeys.cancel),
    pasteLast: chordSchema(1).nullable().default(defaultHotkeys.pasteLast),
    openHistory: chordSchema(1).nullable().default(null),
    openAnalytics: chordSchema(1).nullable().default(null),
    openDictionary: chordSchema(1).nullable().default(null),
    openSettings: chordSchema(1).nullable().default(null),
  })
  .strict() satisfies z.ZodType<Hotkeys>

export const hotkeyEventSchema = z
  .object({
    action: z.enum(hotkeyActions),
    phase: z.enum(['down', 'up', 'cancel']),
    at: z.number(),
  })
  .strict() satisfies z.ZodType<HotkeyEvent>

export type KeyInput = {
  type: 'keydown' | 'keyup'
  code: string
  altKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  metaKey: boolean
}

export type Recorded = { ok: true; shortcut: Shortcut } | { ok: false; error: string }

// What each recorder takes: a chord or one modifier alone, a chord only, or any key with optional modifiers.
export type Accepts = 'shortcut' | 'chord' | 'key'

export const hotkeyAccepts: Record<HotkeyAction, Accepts> = {
  toggle: 'shortcut',
  hold: 'shortcut',
  cancel: 'key',
  pasteLast: 'chord',
  openHistory: 'chord',
  openAnalytics: 'chord',
  openDictionary: 'chord',
  openSettings: 'chord',
}

const loneModifierError: Record<Accepts, string | null> = {
  shortcut: null,
  chord: 'Hold a modifier with a key. A modifier alone cannot be used.',
  key: 'Use a key with optional modifiers, not a modifier alone.',
}

const bareKeyError: Record<Accepts, string | null> = {
  shortcut: 'Hold Control, Option, Shift or Command with the key, or press one modifier alone.',
  chord: 'Hold Control, Option, Shift or Command with the key.',
  key: null,
}

export const unknownKeyMessage = 'That key cannot be used in a shortcut.'

function heldModifiers(input: KeyInput): Modifier[] {
  return modifierNames.filter(
    (name) =>
      ({
        control: input.ctrlKey,
        option: input.altKey,
        shift: input.shiftKey,
        command: input.metaKey,
      })[name],
  )
}

// `lone` is the modifier key that went down with no other modifier held. Releasing it before any other key records it alone.
export function shortcutFromKeyboard(
  input: KeyInput,
  lone: string | null,
  accepts: Accepts = 'shortcut',
): { lone: string | null; result: Recorded | null } {
  const key = byCode.get(input.code)

  if (input.type === 'keyup') {
    if (key?.modifier && lone === input.code) {
      const error = loneModifierError[accepts]

      return {
        lone: null,
        result: error
          ? { ok: false, error }
          : { ok: true, shortcut: { kind: 'modifier', keyCode: key.keyCode } },
      }
    }

    return { lone, result: null }
  }
  if (!key) return { lone: null, result: { ok: false, error: unknownKeyMessage } }

  const modifiers = heldModifiers(input)

  if (key.modifier)
    return {
      lone: modifiers.length === 1 && modifiers[0] === key.modifier ? input.code : null,
      result: null,
    }

  const error = modifiers.length === 0 ? bareKeyError[accepts] : null

  if (error) return { lone: null, result: { ok: false, error } }

  return {
    lone: null,
    result: { ok: true, shortcut: { kind: 'chord', keyCode: key.keyCode, modifiers } },
  }
}

const same = (a: Shortcut, b: Shortcut): boolean =>
  a.kind === b.kind &&
  a.keyCode === b.keyCode &&
  (a.kind === 'modifier' || b.kind === 'modifier' || a.modifiers.join() === b.modifiers.join())

const hotkeyLabels: Record<HotkeyAction, string> = {
  toggle: 'Toggle',
  hold: 'Hold',
  cancel: 'Cancel',
  pasteLast: 'Paste last',
  openHistory: 'Open History',
  openAnalytics: 'Open Analytics',
  openDictionary: 'Open Dictionary',
  openSettings: 'Open Settings',
}

// A modifier alone and a chord that uses it do not conflict. The helper cancels the hold when another key goes down.
export function hotkeyConflict(hotkeys: Hotkeys): string | null {
  for (const [index, first] of hotkeyActions.entries()) {
    for (const second of hotkeyActions.slice(index + 1)) {
      const a = hotkeys[first]
      const b = hotkeys[second]

      if (a && b && same(a, b))
        return `${hotkeyLabels[first]} and ${hotkeyLabels[second]} cannot use the same shortcut.`
    }
  }

  return null
}

export function codeOf(keyCode: number): string | undefined {
  return byKeyCode.get(keyCode)?.code
}

export function formatShortcut(
  shortcut: Shortcut,
  layout: ReadonlyMap<string, string> = new Map(),
): string {
  const key = byKeyCode.get(shortcut.keyCode)

  if (!key) return `Key ${shortcut.keyCode}`

  const typed = layout.get(key.code)
  const label = typed && typed.trim().length === 1 ? typed.toUpperCase() : key.label

  return shortcut.kind === 'modifier'
    ? label
    : [...shortcut.modifiers.map((modifier) => modifierLabel[modifier]), label].join(' + ')
}

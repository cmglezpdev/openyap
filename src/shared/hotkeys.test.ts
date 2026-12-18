import { expect, test } from 'vitest'
import {
  cancelShortcutSchema,
  codeOf,
  defaultHotkeys,
  formatShortcut,
  hotkeyConflict,
  hotkeyActions,
  hotkeyAccepts,
  hotkeyEventSchema,
  hotkeysSchema,
  keyTable,
  shortcutFromKeyboard,
  shortcutSchema,
} from './hotkeys'
import type { Hotkeys, KeyInput, Modifier, Shortcut } from './hotkeys'
import { parseSettings } from './settings'

const none = { altKey: false, ctrlKey: false, shiftKey: false, metaKey: false }

const press = (
  code: string,
  flags: Partial<typeof none> = {},
  type: KeyInput['type'] = 'keydown',
): KeyInput => ({ type, code, ...none, ...flags })

const chord = (keyCode: number, ...modifiers: Modifier[]): Shortcut => ({
  kind: 'chord',
  keyCode,
  modifiers,
})

test('the key table maps every code to one key code and back', () => {
  expect(new Set(keyTable.map((key) => key.code)).size).toBe(keyTable.length)
  expect(new Set(keyTable.map((key) => key.keyCode)).size).toBe(keyTable.length)
  for (const key of keyTable) expect(codeOf(key.keyCode)).toBe(key.code)
  expect(keyTable.find((key) => key.code === 'KeyD')?.keyCode).toBe(2)
  expect(keyTable.find((key) => key.code === 'AltRight')?.keyCode).toBe(61)
})

test('the recorder turns a key with modifiers into a sorted chord and ignores the side of the modifier', () => {
  expect(shortcutFromKeyboard(press('KeyD', { altKey: true }), null).result).toEqual({
    ok: true,
    shortcut: chord(2, 'option'),
  })

  expect(
    shortcutFromKeyboard(
      press('KeyK', { metaKey: true, shiftKey: true, ctrlKey: true, altKey: true }),
      null,
    ).result,
  ).toEqual({ ok: true, shortcut: chord(40, 'control', 'option', 'shift', 'command') })
})

test('the recorder rejects a chord with no modifier and a key outside the table', () => {
  expect(shortcutFromKeyboard(press('KeyD'), null).result).toMatchObject({
    ok: false,
    error: expect.stringContaining('modifier'),
  })

  expect(shortcutFromKeyboard(press('IntlYen', { altKey: true }), null).result).toMatchObject({
    ok: false,
    error: 'That key cannot be used in a shortcut.',
  })

  expect(shortcutFromKeyboard(press('Unidentified'), null).result).toMatchObject({ ok: false })
})

test('a modifier pressed and released alone records that side of the key', () => {
  const down = shortcutFromKeyboard(press('AltRight', { altKey: true }), null)

  expect(down).toEqual({ lone: 'AltRight', result: null })

  expect(shortcutFromKeyboard(press('AltRight', {}, 'keyup'), down.lone).result).toEqual({
    ok: true,
    shortcut: { kind: 'modifier', keyCode: 61 },
  })
})

test('a modifier used with another key never records alone', () => {
  const first = shortcutFromKeyboard(press('AltLeft', { altKey: true }), null)
  const second = shortcutFromKeyboard(press('KeyD', { altKey: true }), first.lone)

  expect(second.result).toEqual({ ok: true, shortcut: chord(2, 'option') })
  expect(shortcutFromKeyboard(press('AltLeft', {}, 'keyup'), second.lone).result).toBeNull()

  const shifted = shortcutFromKeyboard(
    press('ShiftLeft', { altKey: true, shiftKey: true }),
    shortcutFromKeyboard(press('AltRight', { altKey: true }), null).lone,
  )

  expect(
    shortcutFromKeyboard(press('ShiftLeft', { altKey: true }, 'keyup'), shifted.lone).result,
  ).toBeNull()
})

test('identical shortcuts conflict and a modifier alone does not conflict with a chord that uses it', () => {
  const option = chord(2, 'option')

  expect(
    hotkeyConflict({
      ...defaultHotkeys,
      pasteLast: null,
      cancel: null,
      toggle: option,
      hold: option,
    }),
  ).toBe('Toggle and Hold cannot use the same shortcut.')

  expect(
    hotkeyConflict({
      ...defaultHotkeys,
      pasteLast: null,
      cancel: null,
      toggle: { kind: 'modifier', keyCode: 61 },
      hold: { kind: 'modifier', keyCode: 61 },
    }),
  ).not.toBeNull()

  expect(
    hotkeyConflict({
      ...defaultHotkeys,
      pasteLast: null,
      cancel: null,
      toggle: option,
      hold: chord(2, 'option', 'shift'),
    }),
  ).toBeNull()

  expect(
    hotkeyConflict({
      ...defaultHotkeys,
      pasteLast: null,
      cancel: null,
      toggle: option,
      hold: { kind: 'modifier', keyCode: 58 },
    }),
  ).toBeNull()

  expect(
    hotkeyConflict({
      ...defaultHotkeys,
      pasteLast: null,
      cancel: null,
      toggle: { kind: 'modifier', keyCode: 61 },
      hold: { kind: 'modifier', keyCode: 58 },
    }),
  ).toBeNull()

  expect(
    hotkeyConflict({
      ...defaultHotkeys,
      pasteLast: null,
      cancel: null,
      toggle: option,
      hold: null,
    }),
  ).toBeNull()

  expect(hotkeyConflict(defaultHotkeys)).toBeNull()
})

test('shortcuts display the letter of the current layout and fall back to the ANSI label', () => {
  expect(formatShortcut(chord(2, 'option'))).toBe('Option + D')

  expect(formatShortcut(chord(2, 'control', 'shift'), new Map([['KeyD', 'e']]))).toBe(
    'Control + Shift + E',
  )

  expect(formatShortcut({ kind: 'modifier', keyCode: 61 })).toBe('Right Option')
  expect(formatShortcut(chord(49, 'command'), new Map([['Space', ' ']]))).toBe('Command + Space')
  expect(formatShortcut({ kind: 'modifier', keyCode: 999 })).toBe('Key 999')
})

test.each([
  { kind: 'chord', keyCode: 2, modifiers: [] },
  { kind: 'chord', keyCode: 2, modifiers: ['shift', 'option'] },
  { kind: 'chord', keyCode: 2, modifiers: ['option', 'option'] },
  { kind: 'chord', keyCode: 61, modifiers: ['option'] },
  { kind: 'chord', keyCode: 999, modifiers: ['option'] },
  { kind: 'modifier', keyCode: 2 },
  { kind: 'modifier', keyCode: 61, extra: true },
])('the shortcut schema rejects an invalid shortcut: %j', (value) => {
  expect(shortcutSchema.safeParse(value).success).toBe(false)
})

test('settings default to Option+D and Right Option, and keep a saved binding', () => {
  expect(parseSettings('{}').hotkeys).toEqual({
    ...defaultHotkeys,
    toggle: chord(2, 'option'),
    hold: { kind: 'modifier', keyCode: 61 },
    cancel: { kind: 'chord', keyCode: 53, modifiers: [] },
    pasteLast: defaultHotkeys.pasteLast,
  })

  const saved: Hotkeys = {
    ...defaultHotkeys,
    pasteLast: null,
    cancel: null,
    toggle: null,
    hold: chord(40, 'control', 'shift'),
  }

  expect(parseSettings(JSON.stringify({ hotkeys: saved })).hotkeys).toEqual(saved)
  expect(hotkeysSchema.safeParse(saved).success).toBe(true)
})

test('saved settings without Cancel migrate to Escape while explicit null stays disabled', () => {
  const legacy = { toggle: null, hold: chord(40, 'control', 'shift') }

  expect(parseSettings(JSON.stringify({ hotkeys: legacy })).hotkeys).toEqual({
    ...defaultHotkeys,
    ...legacy,
    pasteLast: defaultHotkeys.pasteLast,
    cancel: defaultHotkeys.cancel,
  })

  expect(
    parseSettings(JSON.stringify({ hotkeys: { ...legacy, cancel: null } })).hotkeys.cancel,
  ).toBeNull()
})

test('Cancel permits bare keys and chords but rejects lone modifiers and invalid chords', () => {
  expect(cancelShortcutSchema.safeParse(chord(53)).success).toBe(true)
  expect(cancelShortcutSchema.safeParse(chord(53, 'option')).success).toBe(true)
  for (const value of [
    { kind: 'modifier', keyCode: 61 },
    chord(61),
    chord(999),
    chord(53, 'option', 'option'),
    chord(53, 'shift', 'option'),
  ])
    expect(cancelShortcutSchema.safeParse(value).success).toBe(false)
})

test('Cancel conflicts with matching Toggle or chord Hold, but not a lone modifier Hold', () => {
  const cancel = { kind: 'chord', keyCode: 53, modifiers: ['option'] } satisfies Shortcut

  expect(
    hotkeyConflict({ ...defaultHotkeys, pasteLast: null, toggle: cancel, hold: null, cancel }),
  ).toBe('Toggle and Cancel cannot use the same shortcut.')

  expect(
    hotkeyConflict({ ...defaultHotkeys, pasteLast: null, toggle: null, hold: cancel, cancel }),
  ).toBe('Hold and Cancel cannot use the same shortcut.')

  expect(
    hotkeyConflict({
      ...defaultHotkeys,
      pasteLast: null,
      toggle: null,
      hold: { kind: 'modifier', keyCode: 61 },
      cancel,
    }),
  ).toBeNull()

  expect(
    hotkeyConflict({
      ...defaultHotkeys,
      pasteLast: null,
      toggle: chord(53, 'shift'),
      hold: null,
      cancel,
    }),
  ).toBeNull()
})

test('the Cancel recorder accepts bare Escape and other bare keys, and rejects a lone modifier', () => {
  for (const [code, keyCode] of [
    ['Escape', 53],
    ['KeyD', 2],
  ] as const)
    expect(shortcutFromKeyboard(press(code), null, 'key').result).toEqual({
      ok: true,
      shortcut: chord(keyCode),
    })

  expect(shortcutFromKeyboard(press('Escape', { altKey: true }), null, 'key').result).toEqual({
    ok: true,
    shortcut: chord(53, 'option'),
  })

  const down = shortcutFromKeyboard(press('AltRight', { altKey: true }), null, 'key')

  expect(down.result).toBeNull()

  expect(shortcutFromKeyboard(press('AltRight', {}, 'keyup'), down.lone, 'key').result).toEqual({
    ok: false,
    error: 'Use a key with optional modifiers, not a modifier alone.',
  })
})

test('Paste last defaults on legacy settings, stays disabled when cleared, and rejects bare keys and modifiers', () => {
  const legacy = { toggle: null, hold: null, cancel: null }

  expect(hotkeysSchema.parse(legacy).pasteLast).toEqual(defaultHotkeys.pasteLast)

  expect(parseSettings(JSON.stringify({ hotkeys: legacy })).hotkeys.pasteLast).toEqual(
    defaultHotkeys.pasteLast,
  )

  expect(
    parseSettings(JSON.stringify({ hotkeys: { ...legacy, pasteLast: null } })).hotkeys.pasteLast,
  ).toBeNull()

  for (const pasteLast of [chord(9), { kind: 'modifier', keyCode: 61 }])
    expect(hotkeysSchema.safeParse({ ...legacy, pasteLast }).success).toBe(false)
})

test.each(['toggle', 'hold'] as const)(
  'a legacy %s using the Paste last default keeps its binding and disables replay',
  (action) => {
    const legacy = { toggle: null, hold: null, cancel: null, [action]: defaultHotkeys.pasteLast }
    const loaded = parseSettings(JSON.stringify({ hotkeys: legacy })).hotkeys

    expect(loaded[action]).toEqual(defaultHotkeys.pasteLast)
    expect(loaded.pasteLast).toBeNull()
  },
)

test.each([
  ['toggle', 'Toggle'],
  ['hold', 'Hold'],
  ['cancel', 'Cancel'],
] as const)('Paste last conflicts with %s', (action, label) => {
  expect(
    hotkeyConflict({
      ...defaultHotkeys,
      toggle: null,
      hold: null,
      cancel: null,
      pasteLast: defaultHotkeys.pasteLast,
      [action]: defaultHotkeys.pasteLast,
    }),
  ).toBe(`${label} and Paste last cannot use the same shortcut.`)
})

test('the Paste last recorder takes a chord with a modifier and rejects a bare key or a lone modifier', () => {
  expect(
    shortcutFromKeyboard(press('KeyV', { ctrlKey: true, altKey: true }), null, 'chord').result,
  ).toEqual({
    ok: true,
    shortcut: chord(9, 'control', 'option'),
  })

  expect(shortcutFromKeyboard(press('KeyV'), null, 'chord').result).toEqual({
    ok: false,
    error: 'Hold Control, Option, Shift or Command with the key.',
  })

  const down = shortcutFromKeyboard(press('AltRight', { altKey: true }), null, 'chord')

  expect(shortcutFromKeyboard(press('AltRight', {}, 'keyup'), down.lone, 'chord').result).toEqual({
    ok: false,
    error: 'Hold a modifier with a key. A modifier alone cannot be used.',
  })
})

test('saved settings without Paste last load it as null only when its default clashes', () => {
  const clashing = { toggle: defaultHotkeys.pasteLast, hold: null, cancel: null }

  expect(parseSettings(JSON.stringify({ hotkeys: clashing })).hotkeys.pasteLast).toBeNull()

  const unrelated = { toggle: chord(40, 'option'), hold: chord(40, 'option'), cancel: null }

  expect(parseSettings(JSON.stringify({ hotkeys: unrelated })).hotkeys.pasteLast).toEqual(
    defaultHotkeys.pasteLast,
  )
})

const pageActions = ['openHistory', 'openAnalytics', 'openDictionary', 'openSettings'] as const

test('old settings without page shortcuts load them as unset', () => {
  const oldHotkeys = {
    toggle: defaultHotkeys.toggle,
    hold: defaultHotkeys.hold,
    cancel: defaultHotkeys.cancel,
    pasteLast: defaultHotkeys.pasteLast,
  }

  const loaded = parseSettings(JSON.stringify({ hotkeys: oldHotkeys })).hotkeys

  for (const action of pageActions) expect(loaded[action]).toBeNull()
  expect(loaded).toEqual(defaultHotkeys)
})

test.each(pageActions)('%s conflicts with every other action', (action) => {
  const empty: Hotkeys = {
    ...defaultHotkeys,
    toggle: null,
    hold: null,
    cancel: null,
    pasteLast: null,
  }

  for (const other of hotkeyActions.filter((other) => other !== action)) {
    expect(
      hotkeyConflict({ ...empty, [action]: chord(4, 'control'), [other]: chord(4, 'control') }),
    ).not.toBeNull()
  }
})

test.each(pageActions)('%s accepts chords and rejects bare keys and lone modifiers', (action) => {
  expect(hotkeyEventSchema.parse({ action, phase: 'down', at: 1 }).action).toBe(action)

  expect(hotkeysSchema.parse({ ...defaultHotkeys, [action]: chord(4, 'control') })[action]).toEqual(
    chord(4, 'control'),
  )

  for (const value of [chord(4), { kind: 'modifier', keyCode: 59 }])
    expect(hotkeysSchema.safeParse({ ...defaultHotkeys, [action]: value }).success).toBe(false)

  expect(shortcutFromKeyboard(press('KeyH'), null, hotkeyAccepts[action]).result?.ok).toBe(false)

  const down = shortcutFromKeyboard(
    press('ControlLeft', { ctrlKey: true }),
    null,
    hotkeyAccepts[action],
  )

  expect(
    shortcutFromKeyboard(press('ControlLeft', {}, 'keyup'), down.lone, hotkeyAccepts[action]).result
      ?.ok,
  ).toBe(false)
})

import { expect, test } from 'vitest'
import {
  codeOf,
  defaultHotkeys,
  formatShortcut,
  hotkeyConflict,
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

  expect(hotkeyConflict({ toggle: option, hold: option })).toBe(
    'Toggle and Hold cannot use the same shortcut.',
  )

  expect(
    hotkeyConflict({
      toggle: { kind: 'modifier', keyCode: 61 },
      hold: { kind: 'modifier', keyCode: 61 },
    }),
  ).not.toBeNull()

  expect(hotkeyConflict({ toggle: option, hold: chord(2, 'option', 'shift') })).toBeNull()
  expect(hotkeyConflict({ toggle: option, hold: { kind: 'modifier', keyCode: 58 } })).toBeNull()

  expect(
    hotkeyConflict({
      toggle: { kind: 'modifier', keyCode: 61 },
      hold: { kind: 'modifier', keyCode: 58 },
    }),
  ).toBeNull()

  expect(hotkeyConflict({ toggle: option, hold: null })).toBeNull()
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
    toggle: chord(2, 'option'),
    hold: { kind: 'modifier', keyCode: 61 },
  })

  const saved: Hotkeys = { toggle: null, hold: chord(40, 'control', 'shift') }

  expect(parseSettings(JSON.stringify({ hotkeys: saved })).hotkeys).toEqual(saved)
  expect(hotkeysSchema.safeParse(saved).success).toBe(true)
})

import { describe, expect, it, test } from 'vitest'
import { sessionId } from '@shared/session'
import { defaultHotkeys } from '@shared/hotkeys'
import type { Modifier } from '@shared/hotkeys'
import { trayModel, acceleratorOf } from './tray-model'

const base = { id: sessionId.parse('11111111-1111-1111-1111-111111111111'), seq: 0, startedAt: 1 }

describe('tray menu', () => {
  it('groups dictation, pages, and the app', () => {
    expect(trayModel([], defaultHotkeys).map((group) => group.map((item) => item.id))).toEqual([
      ['toggle'],
      ['analytics', 'history', 'dictionary', 'settings'],
      ['about', 'quit'],
    ])
  })

  it('shows recording and processing from the pill presentation', () => {
    expect(trayModel([{ ...base, state: 'recording' }], defaultHotkeys)[0]).toEqual([
      { id: 'toggle', label: 'Stop Dictation', enabled: true, accelerator: 'Alt+D' },
      { id: 'status', label: 'Recording…', enabled: false },
    ])

    expect(
      trayModel(
        [{ ...base, stoppedAt: 2, state: 'cleaning', audioPath: 'a', rawText: 'hi' }],
        defaultHotkeys,
      )[0],
    ).toEqual([
      { id: 'toggle', label: 'Start Dictation', enabled: true, accelerator: 'Alt+D' },
      { id: 'status', label: 'Cleaning up…', enabled: false },
    ])
  })
})

test('page items show only the saved hotkey accelerators', () => {
  const pages = trayModel([], {
    ...defaultHotkeys,
    openHistory: { kind: 'chord', keyCode: 4, modifiers: ['control', 'option'] },
    openSettings: { kind: 'chord', keyCode: 96, modifiers: ['shift', 'command'] },
  })[1]

  expect(pages).toEqual([
    { id: 'analytics', label: 'Analytics', enabled: true, accelerator: undefined },
    { id: 'history', label: 'History', enabled: true, accelerator: 'Control+Alt+H' },
    { id: 'dictionary', label: 'Dictionary', enabled: true, accelerator: undefined },
    { id: 'settings', label: 'Settings…', enabled: true, accelerator: 'Shift+Command+F5' },
  ])

  expect(trayModel([], defaultHotkeys)[1]?.every((item) => !item.accelerator)).toBe(true)
})

test.each([
  [4, ['control', 'option'], 'Control+Alt+H'],
  [96, ['shift', 'command'], 'Shift+Command+F5'],
  [43, ['control'], 'Control+,'],
  [42, ['option'], 'Alt+\\'],
  [51, ['command'], 'Command+Backspace'],
  [83, ['control'], 'Control+num1'],
  [10, ['control'], undefined],
  [76, ['control'], undefined],
  [999, ['control'], undefined],
] satisfies [number, Modifier[], string | undefined][])(
  'maps key code %i and %j to its Electron accelerator',
  (keyCode, modifiers, expected) => {
    expect(acceleratorOf({ kind: 'chord', keyCode, modifiers })).toBe(expected)
  },
)

test('an unset shortcut or a lone modifier has no accelerator', () => {
  expect(acceleratorOf(null)).toBeUndefined()
  expect(acceleratorOf({ kind: 'modifier', keyCode: 61 })).toBeUndefined()
})

test('the dictation item shows the Toggle chord, and nothing when Toggle is a lone modifier', () => {
  expect(trayModel([], defaultHotkeys)[0]?.[0]?.accelerator).toBe('Alt+D')

  expect(
    trayModel([], { ...defaultHotkeys, toggle: { kind: 'modifier', keyCode: 61 } })[0]?.[0]
      ?.accelerator,
  ).toBeUndefined()
})

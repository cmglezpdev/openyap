import { expect, test, vi } from 'vitest'
import { hotkeyActions } from '@shared/hotkeys'
import type { HotkeyEvent } from '@shared/hotkeys'
import { createPageHotkeys } from './pages'

test('page hotkeys open their page on down and ignore other actions and phases', () => {
  let listener: (event: HotkeyEvent) => void = () => {}
  const off = vi.fn()

  const platform = {
    onHotkey(callback: typeof listener) {
      listener = callback

      return off
    },
  }

  const main = { open: vi.fn() }
  const dispose = createPageHotkeys({ platform, main })

  for (const action of hotkeyActions)
    for (const phase of ['up', 'cancel'] as const) listener({ action, phase, at: 1 })
  for (const action of ['toggle', 'hold', 'cancel', 'pasteLast'] as const)
    listener({ action, phase: 'down', at: 1 })

  expect(main.open).not.toHaveBeenCalled()

  for (const action of ['openHistory', 'openAnalytics', 'openDictionary', 'openSettings'] as const)
    listener({ action, phase: 'down', at: 1 })

  expect(main.open.mock.calls).toEqual([['history'], ['analytics'], ['dictionary'], ['settings']])
  dispose()
  expect(off).toHaveBeenCalledOnce()
})

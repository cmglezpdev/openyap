import { describe, expect, it } from 'vitest'
import { sessionId } from '@shared/session'
import { trayModel } from './tray-model'

const base = { id: sessionId.parse('11111111-1111-1111-1111-111111111111'), seq: 0, startedAt: 1 }

describe('tray menu', () => {
  it('offers stable navigation and quit items at rest', () => {
    expect(trayModel([], false)).toEqual([
      { id: 'toggle', label: 'Start Dictation', enabled: true },
      { id: 'analytics', label: 'Analytics', enabled: true },
      { id: 'history', label: 'History', enabled: true },
      { id: 'settings', label: 'Settings…', enabled: true },
      { id: 'open', label: 'Open OpenYap', enabled: true },
      { id: 'quit', label: 'Quit OpenYap', enabled: true },
    ])
  })

  it('offers to hide the main window while it is visible', () => {
    expect(trayModel([], true)).toContainEqual({ id: 'hide', label: 'Hide OpenYap', enabled: true })
    expect(trayModel([], true).map((item) => item.id)).not.toContain('open')
  })

  it('shows recording and processing from the pill presentation', () => {
    expect(trayModel([{ ...base, state: 'recording' }], false).slice(0, 2)).toEqual([
      { id: 'toggle', label: 'Stop Dictation', enabled: true },
      { id: 'status', label: 'Recording…', enabled: false },
    ])

    expect(
      trayModel([{ ...base, state: 'cleaning', audioPath: 'a', rawText: 'hi' }], false).slice(0, 2),
    ).toEqual([
      { id: 'toggle', label: 'Start Dictation', enabled: true },
      { id: 'status', label: 'Cleaning up…', enabled: false },
    ])
  })
})

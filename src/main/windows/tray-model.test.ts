import { describe, expect, it } from 'vitest'
import { sessionId } from '@shared/session'
import { trayModel } from './tray-model'

const base = { id: sessionId.parse('11111111-1111-1111-1111-111111111111'), seq: 0, startedAt: 1 }

describe('tray menu', () => {
  it('groups dictation, pages, and the app', () => {
    expect(trayModel([], false).map((group) => group.map((item) => item.id))).toEqual([
      ['toggle'],
      ['analytics', 'history', 'settings'],
      ['open', 'quit'],
    ])
  })

  it('offers to hide the main window while it is visible', () => {
    const items = trayModel([], true).flat()

    expect(items).toContainEqual({ id: 'hide', label: 'Hide OpenYap', enabled: true })
    expect(items.map((item) => item.id)).not.toContain('open')
  })

  it('shows recording and processing from the pill presentation', () => {
    expect(trayModel([{ ...base, state: 'recording' }], false)[0]).toEqual([
      { id: 'toggle', label: 'Stop Dictation', enabled: true },
      { id: 'status', label: 'Recording…', enabled: false },
    ])

    expect(
      trayModel([{ ...base, state: 'cleaning', audioPath: 'a', rawText: 'hi' }], false)[0],
    ).toEqual([
      { id: 'toggle', label: 'Start Dictation', enabled: true },
      { id: 'status', label: 'Cleaning up…', enabled: false },
    ])
  })
})

import { describe, expect, it } from 'vitest'
import type { UpdateState } from '@shared/update'
import {
  downloadProgress,
  shouldCloseSidebarPeek,
  updateButtonView,
  updateTooltip,
} from './update-view'

const release = { version: '0.1.1', notes: [] }

describe('update button presentation', () => {
  it.each([
    [{ kind: 'unsupported', reason: 'development' }, true, false, null, false, false],
    [{ kind: 'unsupported', reason: 'read-only-location' }, true, false, null, false, false],
    [{ kind: 'idle', checkedAt: null }, false, false, null, true, false],
    [{ kind: 'checking' }, false, true, null, false, false],
    [{ kind: 'available', release }, false, false, 'update', true, true],
    [
      { kind: 'downloading', release, received: 42, total: 115 },
      false,
      false,
      'update',
      false,
      true,
    ],
    [{ kind: 'waiting', release, stage: 'download' }, false, false, 'update', false, true],
    [{ kind: 'waiting', release, stage: 'install' }, false, false, 'update', false, true],
    [{ kind: 'installing', release }, false, true, 'update', false, true],
    [{ kind: 'error', message: 'Offline', retry: 'check' }, false, false, 'error', true, true],
    [
      { kind: 'error', message: 'Offline', retry: 'download', release },
      false,
      false,
      'error',
      true,
      true,
    ],
  ] satisfies [UpdateState, boolean, boolean, string | null, boolean, boolean][])(
    'presents %j',
    (state, hidden, spinning, dot, canCheck, popover) => {
      expect(updateButtonView(state)).toEqual({ hidden, spinning, dot, canCheck, popover })
    },
  )

  it('shows the last check age without negative elapsed time', () => {
    expect(updateTooltip({ kind: 'idle', checkedAt: null }, '0.1.0', false, 0)).toBe(
      'Check for updates · Not checked yet',
    )

    for (const [minutes, age] of [
      [-1, 'just now'],
      [0, 'just now'],
      [4, '4 min ago'],
      [120, '2 hr ago'],
    ] satisfies [number, string][]) {
      expect(updateTooltip({ kind: 'idle', checkedAt: 0 }, '0.1.0', false, minutes * 60_000)).toBe(
        `Check for updates · Checked ${age}`,
      )
    }
  })

  it('confirms only a completed manual check and includes the current version', () => {
    expect(updateTooltip({ kind: 'idle', checkedAt: 1 }, '0.1.0', true, 1)).toBe(
      'OpenYap is up to date · 0.1.0',
    )

    expect(updateTooltip({ kind: 'checking' }, '0.1.0', true, 1)).toBe('Checking for updates…')
  })

  it('renders byte progress in MB and handles an unknown total or overshoot', () => {
    expect(downloadProgress(42_000_000, 115_000_000)).toEqual({
      value: (42 / 115) * 100,
      text: '42 of 115 MB',
      announcement: 'Downloaded 25%',
    })

    expect(downloadProgress(120, 115).value).toBe(100)
  })

  it.each([
    [0, 'Downloaded 0%'],
    [24, 'Downloaded 0%'],
    [25, 'Downloaded 25%'],
    [74, 'Downloaded 50%'],
    [99, 'Downloaded 75%'],
    [100, 'Downloaded 100%'],
  ])('announces each quarter of the download, %i of 100', (received, announcement) => {
    expect(downloadProgress(received, 100).announcement).toBe(announcement)
  })

  it.each([0, 42_000_000])(
    'omits byte progress while the total is unknown, received %i',
    (received) => {
      expect(downloadProgress(received, 0)).toEqual({ value: null, text: null, announcement: null })
    },
  )

  it.each([
    [false, false, false, true],
    [true, false, false, false],
    [false, true, false, false],
    [false, false, true, false],
    [true, true, false, false],
    [true, false, true, false],
    [false, true, true, false],
    [true, true, true, false],
  ])(
    'closes the sidebar peek only after pointer, popover and focus leave: %j, %j, %j',
    (pointerInside, popoverOpen, focusVisible, close) => {
      expect(shouldCloseSidebarPeek({ pointerInside, popoverOpen, focusVisible })).toBe(close)
    },
  )
})

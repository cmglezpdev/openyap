import { expect, test } from 'vitest'
import type { SessionId } from '@shared/session'
import { pillPosition, pillSize, sizeStep } from './position'

const primary = { x: 0, y: 25, width: 1440, height: 875 }
const left = { x: -1920, y: 0, width: 1920, height: 1080 }

test('default pill position is bottom center of the primary work area', () => {
  expect(pillPosition('center', [primary, left], primary)).toEqual({ x: 656, y: 830 })
})

test('saved position stays on its connected display and clamps fully inside it', () => {
  expect(pillPosition({ x: -900, y: 800 }, [primary, left], primary)).toEqual({ x: -900, y: 800 })
  expect(pillPosition({ x: -40, y: 1050 }, [primary, left], primary)).toEqual({ x: -128, y: 1026 })
})

test('a removed display restores to the nearest connected work area', () => {
  expect(pillPosition({ x: -900, y: 1500 }, [primary], primary)).toEqual({ x: 0, y: 846 })
})

test('expanded presentations clamp their full width and height to a connected display', () => {
  expect(pillPosition({ x: 1400, y: 890 }, [primary], primary, { width: 238, height: 88 })).toEqual(
    { x: 1202, y: 812 },
  )
})

test.each([
  { x: 0, y: 25 },
  { x: primary.width - pillSize.width, y: 25 },
  { x: 0, y: primary.y + primary.height - pillSize.height },
  { x: primary.width - pillSize.width, y: primary.y + primary.height - pillSize.height },
])('a notice resize returns the pill to its exact anchor at screen edges: %j', async (anchor) => {
  const { pillBoundsFromAnchor } = await import('./position')
  const idle = pillBoundsFromAnchor(anchor, pillSize, [primary], primary)
  const notice = pillBoundsFromAnchor(anchor, { width: 328, height: 150 }, [primary], primary)

  expect(notice.x).toBeGreaterThanOrEqual(primary.x)
  expect(notice.y).toBeGreaterThanOrEqual(primary.y)
  expect(notice.x + notice.width).toBeLessThanOrEqual(primary.x + primary.width)
  expect(notice.y + notice.height).toBeLessThanOrEqual(primary.y + primary.height)
  expect(pillBoundsFromAnchor(anchor, pillSize, [primary], primary)).toEqual(idle)
  expect(idle).toEqual({ ...anchor, ...pillSize })
})

test('a drag moves the window even when the size comes from its current bounds', async () => {
  const { pillBoundsFromAnchor } = await import('./position')
  const currentBounds = { x: 10, y: 20, ...pillSize }

  expect(pillBoundsFromAnchor({ x: 500, y: 400 }, currentBounds, [primary], primary)).toEqual({
    x: 500,
    y: 400,
    ...pillSize,
  })
})

test('a window pushed in from the edge reports the anchor that reproduces its bounds', async () => {
  const { anchorFromBounds, pillBoundsFromAnchor } = await import('./position')
  const anchor = { x: primary.width - pillSize.width, y: 400 }
  const bounds = pillBoundsFromAnchor(anchor, { width: 328, height: 150 }, [primary], primary)
  const origin = anchorFromBounds(bounds)

  const dragged = pillBoundsFromAnchor({ ...origin, x: origin.x - 50 }, bounds, [primary], primary)

  expect(pillBoundsFromAnchor(origin, bounds, [primary], primary)).toEqual(bounds)
  expect(dragged.x).toBe(bounds.x - 50)
})

test('a window of odd width drags by exactly the pointer distance', async () => {
  const { anchorFromBounds, pillBoundsFromAnchor } = await import('./position')
  const bounds = { x: 647, y: 400, width: 147, height: 54 }
  const origin = anchorFromBounds(bounds)

  const dragged = pillBoundsFromAnchor({ ...origin, x: origin.x - 50 }, bounds, [primary], primary)

  expect(Number.isInteger(origin.x)).toBe(true)
  expect(pillBoundsFromAnchor(origin, bounds, [primary], primary).x).toBe(bounds.x)
  expect(dragged.x).toBe(bounds.x - 50)
})

test('a window that must grow does so at once and one that must shrink waits', () => {
  const idle = { width: 128, height: 54 }
  const recording = { width: 152, height: 68 }

  expect(sizeStep(idle, recording)).toEqual({ now: recording, later: null })
  expect(sizeStep(recording, idle)).toEqual({ now: recording, later: idle })
  expect(sizeStep(recording, recording)).toEqual({ now: recording, later: null })

  // Wider but shorter: take the larger of each side now, settle on the wanted size later.
  expect(sizeStep({ width: 152, height: 54 }, { width: 128, height: 68 })).toEqual({
    now: { width: 152, height: 68 },
    later: { width: 128, height: 68 },
  })
})

test('each label resize keeps the capsule bottom at the saved anchor', async () => {
  const { pillBoundsFromAnchor } = await import('./position')
  const { pillWindowSize, processingLabels } = await import('@shared/pill')
  const anchor = pillPosition('center', [primary], primary)

  for (const status of Object.values(processingLabels)) {
    const bounds = pillBoundsFromAnchor(
      anchor,
      pillWindowSize({
        kind: 'processing',
        id: 'session' as SessionId,
        state: 'transcribing',
        ...status,
      }),
      [primary],
      primary,
    )

    expect(bounds.y + bounds.height).toBe(anchor.y + pillSize.height)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(primary.x + primary.width)
  }
})

test.each([
  ['left', 16],
  ['center', 656],
  ['right', 1296],
] as const)('the %s dock sits at the bottom of the primary work area', (dock, x) => {
  expect(pillPosition(dock, [left, primary], primary)).toEqual({ x, y: 830 })

  const offset = { ...primary, x: 200, y: -600 }

  expect(pillPosition(dock, [left, offset], offset)).toEqual({ x: x + 200, y: 205 })
})

const camera = { displayId: 1, left: 610, width: 220, height: 38 }

test.each([
  ['corner', false, camera, 492, 456, 70],
  ['wide', false, camera, 452, 536, 70],
  ['corner', false, null, 602, 236, 66],
  ['wide', false, null, 562, 316, 66],
  ['corner', true, camera, 452, 536, 70],
  ['wide', true, camera, 452, 536, 70],
  ['corner', true, null, 562, 316, 66],
] as const)(
  'notch %s with summary %s is top flush and reserves room for the corner curves and animation',
  async (layout, summary, notch, x, width, height) => {
    const { notchBounds, notchWindowWidth } = await import('./position')
    const display = { x: -1440, y: -900, width: 1440, height: 900 }
    const wanted = notchWindowWidth(layout, summary, notch)

    expect(notchBounds({ display, notch, width: wanted, contentHeight: 0 })).toEqual({
      x: x - 1440,
      y: -900,
      width,
      height,
    })

    expect(notchBounds({ display, notch, width: wanted, contentHeight: 220 })).toEqual({
      x: x - 1440,
      y: -900,
      width,
      height: 252,
    })
  },
)

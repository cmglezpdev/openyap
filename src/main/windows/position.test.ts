import { expect, test } from 'vitest'
import { pillPosition } from './position'

const primary = { x: 0, y: 25, width: 1440, height: 875 }
const left = { x: -1920, y: 0, width: 1920, height: 1080 }

test('default pill position is bottom center of the primary work area', () => {
  expect(pillPosition(null, [primary, left], primary)).toEqual({ x: 664, y: 842 })
})

test('saved position stays on its connected display and clamps fully inside it', () => {
  expect(pillPosition({ x: -900, y: 800 }, [primary, left], primary)).toEqual({ x: -900, y: 800 })
  expect(pillPosition({ x: -40, y: 1050 }, [primary, left], primary)).toEqual({ x: -112, y: 1046 })
})

test('a removed display restores to the nearest connected work area', () => {
  expect(pillPosition({ x: -900, y: 1500 }, [primary], primary)).toEqual({ x: 0, y: 866 })
})

test('expanded presentations clamp their full width and height to a connected display', () => {
  expect(pillPosition({ x: 1400, y: 890 }, [primary], primary, { width: 238, height: 88 })).toEqual(
    { x: 1202, y: 812 },
  )
})

test.each([
  { x: 0, y: 25 },
  { x: 1328, y: 25 },
  { x: 0, y: 866 },
  { x: 1328, y: 866 },
])('a notice resize returns the pill to its exact anchor at screen edges: %j', async (anchor) => {
  const { pillBoundsFromAnchor, pillSize } = await import('./position')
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
  const { pillBoundsFromAnchor, pillSize } = await import('./position')
  const currentBounds = { x: 10, y: 20, ...pillSize }

  expect(pillBoundsFromAnchor({ x: 500, y: 400 }, currentBounds, [primary], primary)).toEqual({
    x: 500,
    y: 400,
    ...pillSize,
  })
})

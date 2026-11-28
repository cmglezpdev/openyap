import { expect, test } from 'vitest'
import { pillPosition } from './position'

const primary = { x: 0, y: 25, width: 1440, height: 875 }
const left = { x: -1920, y: 0, width: 1920, height: 1080 }

test('default pill position is bottom center of the primary work area', () => {
  expect(pillPosition(null, [primary, left], primary)).toEqual({ x: 644, y: 812 })
})
test('saved position stays on its connected display and clamps fully inside it', () => {
  expect(pillPosition({ x: -900, y: 800 }, [primary, left], primary)).toEqual({ x: -900, y: 800 })
  expect(pillPosition({ x: -40, y: 1050 }, [primary, left], primary)).toEqual({ x: -152, y: 1016 })
})
test('a removed display restores to the nearest connected work area', () => {
  expect(pillPosition({ x: -900, y: 1500 }, [primary], primary)).toEqual({ x: 0, y: 836 })
})

test('expanded presentations clamp their full width and height to a connected display', () => {
  expect(pillPosition({ x: 1400, y: 890 }, [primary], primary, { width: 238, height: 88 })).toEqual({ x: 1202, y: 812 })
})

import { expect, test } from 'vitest'
import { parseSettings } from './settings'

test('settings restore integer coordinates including negative display positions', () => {
  expect(parseSettings('{"pillPosition":{"x":-900,"y":120}}')).toEqual({ pillPosition: { x: -900, y: 120 } })
  expect(parseSettings('{"pillPosition":null}')).toEqual({ pillPosition: null })
})

test.each(['', '{}', 'null', '{', '{"pillPosition":{"x":"3","y":4}}',
  '{"pillPosition":{"x":3}}', '{"pillPosition":{"x":1.5,"y":3}}', '{"pillPosition":null,"extra":true}'])(
  'invalid settings fall back to defaults: %s', contents => {
    expect(parseSettings(contents)).toEqual({ pillPosition: null })
  },
)

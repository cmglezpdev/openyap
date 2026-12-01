import { expect, test } from 'vitest'
import { mainWindowChrome } from './main-chrome'

test('macOS keeps native traffic lights inside the app header', () => {
  expect(mainWindowChrome('darwin', 'gradient')).toEqual({
    titleBarStyle: 'hidden',
    backgroundColor: '#151515',
    trafficLightPosition: { x: 23, y: 19 },
  })
})

test.each(['win32', 'linux'] as const)(
  '%s reserves native caption controls with theme colors',
  (platform) => {
    for (const [theme, color] of [
      ['gradient', '#151515'],
      ['graphite', '#171717'],
      ['noise', '#090909'],
    ] as const) {
      expect(mainWindowChrome(platform, theme)).toEqual({
        titleBarStyle: 'hidden',
        backgroundColor: color,
        titleBarOverlay: { color, symbolColor: '#ededed', height: 48 },
      })
    }
  },
)

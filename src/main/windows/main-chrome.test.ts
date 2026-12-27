import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { theme } from '@shared/theme'
import { mainWindowChrome } from './main-chrome'

test.each(theme.options)('the window opens in the background colour of the %s theme', (name) => {
  const css = readFileSync('src/renderer/app/globals.css', 'utf8')
  const tokens = css.split(`\n[data-theme='${name}'] {`)[1]?.split('}')[0]

  expect(tokens).toContain(`--background: ${mainWindowChrome('darwin', name).backgroundColor};`)
})

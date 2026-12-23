import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { notchFillet, sizeTransitionMs, windowMargin } from '@shared/pill'
import { notchDropMs } from './PillView'

const css = readFileSync('src/renderer/pill/pill.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** The body of the rule whose whole selector list is `selector`. */
const rule = (selector: string): string => {
  const found = css
    .split('}')
    .map((block) => block.split('{'))
    .find((parts) => parts.at(-2)?.trim() === selector)

  if (!found) throw new Error(`pill.css has no rule for ${selector}`)

  return found.at(-1)!
}

test('pill.css draws with the sizes and times that main uses for the window', () => {
  expect(rule('#root')).toContain(`padding: ${windowMargin}px;`)
  expect(rule('.capsule')).toContain(`width ${sizeTransitionMs}ms`)
  expect(rule('.capsule')).toContain(`height ${sizeTransitionMs}ms`)
  expect(rule('.notch-shape::before,\n.notch-shape::after')).toContain(`width: ${notchFillet}px;`)
  expect(rule('.notch-shape::before')).toContain(`left: -${notchFillet}px;`)
  expect(rule('.notch-shape::after')).toContain(`right: -${notchFillet}px;`)
  expect(rule('.notch-row')).toContain(`transition: height ${notchDropMs}ms`)
})

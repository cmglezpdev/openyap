// Screenshots of a built prototype, headless, with console errors reported.
//   node docs/prototypes/ui2/kit/shoot.mjs <built.html> <out dir> <state> [<state> ...]
// A state is a URL hash without '#', for example "nav=2&page=analytics&analytics=B&size=compact&theme=noise".
// Add "@click=<css selector>" parts after it to click before the shot, "@hover=<css>", "@press=<key>", "@wait=<ms>", "@scroll=<px>".
// Parts run in order: "nav=1&page=stt @click=.btn @wait=600 @name=picker"
// Options: --full shoots the whole desktop with the prototype bar (default: the window only), --reduced turns on reduced motion,
//          --view 1600x1040 sets the viewport.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const args = process.argv.slice(2)

const take = (name, withValue) => {
  const index = args.indexOf(name)

  if (index < 0) return undefined

  return args.splice(index, withValue ? 2 : 1).at(-1)
}

const full = take('--full')
const reduced = take('--reduced')
const [width, height] = (take('--view', true) ?? '1600x1060').split('x').map(Number)
const [file, out, ...states] = args

if (!file || !out || !states.length) {
  console.error(
    'usage: shoot.mjs <built.html> <out dir> <state> [<state> ...] [--full] [--reduced] [--view WxH]',
  )

  process.exit(1)
}

mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ headless: true })

const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: 2,
  reducedMotion: reduced ? 'reduce' : 'no-preference',
})

let problems = 0

for (const [index, text] of states.entries()) {
  const [hash, ...steps] = text.split(/\s+(?=@)/)
  const page = await context.newPage()

  const report = (kind) => (value) => {
    problems += 1
    console.error(`  ${kind}: ${value.text?.() ?? value.message ?? value}`)
  }

  page.on('pageerror', report('page error'))

  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) report(`console ${message.type()}`)(message)
  })

  page.on('request', (request) => {
    if (!request.url().startsWith('file:') && !request.url().startsWith('data:'))
      report('network request')(request.url())
  })

  await page.goto(`${pathToFileURL(resolve(file))}#${hash}`)
  await page.waitForTimeout(900)

  let name = `${String(index + 1).padStart(2, '0')}-${hash.replaceAll(/[^\w]+/g, '-')}`.slice(0, 90)

  for (const step of steps) {
    const [, action, value] = step.match(/^@(\w+)=([\s\S]*)$/) ?? []

    if (action === 'click') await page.locator(value).first().click({ timeout: 4000 })
    else if (action === 'hover') await page.locator(value).first().hover({ timeout: 4000 })
    else if (action === 'press') await page.keyboard.press(value)
    else if (action === 'type') await page.keyboard.type(value)
    else if (action === 'wait') await page.waitForTimeout(Number(value))
    else if (action === 'scroll')
      await page
        .locator('.sh-scroll')
        .last()
        .evaluate((node, top) => (node.scrollTop = top), Number(value))
    else if (action === 'name') name = value
    else throw new Error(`unknown step ${step}`)

    await page.waitForTimeout(action === 'wait' ? 0 : 550)
  }

  // Things that reach past the window or scroll sideways.
  const overflow = await page.evaluate(() => {
    const found = []

    for (const scroll of document.querySelectorAll('.sh-scroll'))
      if (scroll.scrollWidth > scroll.clientWidth + 1)
        found.push(`page scrolls sideways by ${scroll.scrollWidth - scroll.clientWidth}px`)
    const win = document.querySelector('.win').getBoundingClientRect()

    for (const node of document.querySelectorAll('.layer > .popover, .layer .dialog')) {
      const box = node.getBoundingClientRect()

      if (
        box.left < win.left ||
        box.top < win.top ||
        box.right > win.right ||
        box.bottom > win.bottom
      )
        found.push(`${node.className} leaves the window`)
    }

    return found
  })

  for (const line of overflow) report('layout')(line)
  const path = join(out, `${name}.png`)

  await (full ? page : page.locator('.win')).screenshot({ path })
  console.log(path)
  await page.close()
}

await browser.close()
console.log(problems ? `${problems} problems` : 'no console errors, no layout problems')
process.exit(problems ? 1 : 0)

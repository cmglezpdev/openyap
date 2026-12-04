// Renders the images that links and home screens show: public/og.png, the headline over the
// Analytics screen of the page's app film, and public/apple-touch-icon.png, the app icon.
// Run `pnpm --filter @openyap/site og` on a Mac after a build: both use the Mac system font.
import { chromium } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

const dist = new URL('../dist/', import.meta.url).pathname
const out = new URL('../public/', import.meta.url).pathname
const icon = await readFile(new URL('../../resources/icon.svg', import.meta.url), 'utf8')

const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname
  const file = join(dist, path.endsWith('/') ? path + 'index.html' : path)

  try {
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
    res.end(await readFile(file))
  } catch {
    res.writeHead(404).end()
  }
})

await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

const address = server.address()
const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined })

try {
  // The Analytics film at 4.4 s: the 30-day chart with a day's tooltip open.
  const film = await browser.newPage({
    viewport: { width: 1600, height: 1100 },
    deviceScaleFactor: 2,
  })

  await film.goto(`${origin}/#film=analytics&t=4.4`)
  await film.waitForTimeout(800)
  await film.addStyleTag({ content: 'html, body { background: transparent !important }' })

  const shot = await film.locator('#stage-fit .app').screenshot({ omitBackground: true })
  const card = await browser.newPage({ viewport: { width: 1200, height: 630 } })

  await card.setContent(cardHTML(shot.toString('base64')))
  await card.evaluate(() => document.fonts.ready)
  await writeFile(join(out, 'og.png'), await card.screenshot())

  const touch = await browser.newPage({ viewport: { width: 180, height: 180 } })

  // iOS rounds the corners itself, so the icon's own square fills the image.
  await touch.setContent(
    `<body style="margin:0;background:#0c0c0d">${icon.replace(
      /viewBox="[^"]*"/,
      'viewBox="100 100 824 824" width="180" height="180" style="display:block"',
    )}</body>`,
  )

  await writeFile(join(out, 'apple-touch-icon.png'), await touch.screenshot())
} finally {
  await browser.close()
  server.close()
}

function cardHTML(app: string) {
  return `<!doctype html><html><head><style>
  * { box-sizing: border-box }
  body {
    margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative;
    background: radial-gradient(900px 420px at 50% 112%, #c6f43224, transparent 70%), #151515;
    color: #fafafa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  }
  .brand { position: absolute; top: 44px; left: 64px; display: flex; align-items: center; gap: 12px; font-size: 24px; font-weight: 600; letter-spacing: -0.02em }
  .brand svg { width: 38px; height: 38px }
  .tag { position: absolute; top: 50px; right: 64px; font-size: 18px; color: #a1a1a1 }
  .tag b { color: #c6f432; font-weight: 600 }
  h1 { position: absolute; top: 108px; left: 0; right: 0; margin: 0; text-align: center; font-size: 66px; line-height: 1; font-weight: 600; letter-spacing: -0.045em }
  h1 span { color: #8f8f8f }
  .app {
    position: absolute; left: 50%; top: 214px; width: 900px; transform: translateX(-50%);
    border-radius: 14px; box-shadow: 0 30px 80px #000c, 0 0 0 1px #ffffff14;
  }
  .fade { position: absolute; inset: auto 0 0 0; height: 120px; background: linear-gradient(transparent, #151515) }
  </style></head><body>
  <div class="brand">${icon.replace(/width="1024" height="1024"/, '')}OpenYap</div>
  <div class="tag"><b>Free</b> and open source · macOS</div>
  <h1>Stop typing. <span>Talk into any app.</span></h1>
  <img class="app" src="data:image/png;base64,${app}">
  <div class="fade"></div>
  </body></html>`
}

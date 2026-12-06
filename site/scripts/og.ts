// Renders the images that links, home screens and the README show: public/og.png and the README
// banner (the same card at twice the size), the headline over the Analytics screen of the page's
// app film with the pill recording below, and public/apple-touch-icon.png, the app icon.
// Run `pnpm --dir site og` on a Mac after a build: they use the Mac system font.
import { chromium } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

const dist = new URL('../dist/', import.meta.url).pathname
const out = new URL('../public/', import.meta.url).pathname
const banner = new URL('../../docs/assets/banner.png', import.meta.url).pathname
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

  const body = await readFile(file).catch(() => null)

  if (!body) return res.writeHead(404).end()

  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
  res.end(body)
})

await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

const address = server.address()
const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined })

try {
  // The Analytics film at 2.6 s: the 30-day chart once its bars have grown, without the cursor.
  const film = await browser.newPage({
    viewport: { width: 1600, height: 1100 },
    deviceScaleFactor: 2,
  })

  await film.goto(`${origin}/#film=analytics&t=2.6`)
  await film.waitForTimeout(800)

  await film.addStyleTag({
    content: 'html, body { background: transparent !important } .cursor { display: none }',
  })

  const shot = await film.locator('#stage-fit .app').screenshot({ omitBackground: true })

  for (const [path, scale] of [
    [join(out, 'og.png'), 1],
    [banner, 2],
  ] as const) {
    const card = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: scale,
    })

    await card.setContent(cardHTML(shot.toString('base64')))
    await card.evaluate(() => document.fonts.ready)
    await writeFile(path, await card.screenshot())
  }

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
  const bars = [5, 9, 16, 11, 20, 14, 7, 18, 12, 6, 10, 4].map(
    (h) => `<i style="height:${h}px"></i>`,
  )

  return `<!doctype html><html><head><style>
  * { box-sizing: border-box }
  body {
    margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; background: #090909;
    color: #fafafa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  }
  .grid {
    position: absolute; inset: 0; background-size: 40px 40px;
    background-image: linear-gradient(#ffffff08 1px, transparent 1px), linear-gradient(90deg, #ffffff08 1px, transparent 1px);
    mask-image: radial-gradient(70% 70% at 50% 30%, #000 30%, transparent 80%);
  }
  .glow { position: absolute; left: 240px; top: 240px; width: 720px; height: 320px; border-radius: 50%; background: #c6f43218; filter: blur(90px) }
  .brand { position: absolute; top: 40px; left: 0; right: 0; display: flex; justify-content: center; align-items: center; gap: 12px; font-size: 22px; font-weight: 600; letter-spacing: -0.02em }
  .brand svg { width: 34px; height: 34px }
  h1 { position: absolute; top: 100px; left: 0; right: 0; margin: 0; text-align: center; font-size: 56px; line-height: 1; font-weight: 700; letter-spacing: -0.045em }
  h1 span { color: #7c7c7c }
  .app {
    position: absolute; left: 50%; top: 204px; width: 880px; transform: translateX(-50%);
    border-radius: 14px; box-shadow: 0 40px 120px -20px #000, 0 0 0 1px #ffffff1f;
  }
  .fade { position: absolute; inset: auto 0 0 0; height: 200px; background: linear-gradient(transparent, #090909 62%) }
  .say { position: absolute; left: 50%; top: 540px; transform: translateX(-50%); display: flex; align-items: center; gap: 84px }
  .bubble {
    padding: 12px 18px; border: 1px solid #ffffff24; border-radius: 14px; background: #151515f2;
    box-shadow: 0 20px 60px -10px #000; font-size: 18px; color: #f2f2f2; white-space: nowrap;
  }
  .bubble i { display: inline-block; width: 2px; height: 22px; margin-left: 2px; vertical-align: -4px; background: #c6f432 }
  .pill {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 150px; height: 36px; padding: 0 5px;
    border: 1px solid #ffffff2e; border-radius: 40px; background: #0b0b0b; transform: scale(1.5);
    box-shadow: 0 2px 8px #00000066, inset 0 1px 0 #ffffff14, 0 20px 50px -8px #000;
  }
  .ctl { width: 26px; height: 26px; padding: 6px; border-radius: 50%; background: #2a2a2a; color: #ededed }
  .ctl.ok { background: #c6f432; color: #0b0b0b }
  .ctl svg { display: block; width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round }
  .bars { flex: 1; display: flex; align-items: center; justify-content: center; gap: 3px }
  .bars i { width: 3px; border-radius: 3px; background: #f2f2f2 }
  </style></head><body>
  <div class="grid"></div>
  <div class="brand">${icon.replace(/width="1024" height="1024"/, '')}OpenYap</div>
  <h1>Stop typing. <span>Talk into any app.</span></h1>
  <div class="glow"></div>
  <img class="app" src="data:image/png;base64,${app}">
  <div class="fade"></div>
  <div class="say">
    <div class="bubble">Can we move the design review to Thursday?<i></i></div>
    <div class="pill">
      <div class="ctl"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></div>
      <div class="bars">${bars.join('')}</div>
      <div class="ctl ok"><svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></svg></div>
    </div>
  </div>
  </body></html>`
}

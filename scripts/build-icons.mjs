import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow } from 'electron'

app.dock?.hide()

const resources = fileURLToPath(new URL('../resources/', import.meta.url))

async function buildIcons() {
  await app.whenReady()

  const temporary = await mkdtemp(join(tmpdir(), 'openyap-icons-'))

  try {
    const iconset = join(temporary, 'icon.iconset')

    await mkdir(iconset)

    const svg = await readFile(join(resources, 'icon.svg'), 'utf8')

    const window = new BrowserWindow({
      show: false,
      transparent: true,
      frame: false,
      useContentSize: true,
      webPreferences: { offscreen: true, backgroundThrottling: false },
    })

    await window.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(`<style>html,body{margin:0;width:100%;height:100%}svg{display:block;width:100%;height:100%}</style>${svg}`)}`,
    )

    for (const size of [16, 32, 128, 256, 512]) {
      for (const scale of [1, 2]) {
        const pixels = size * scale

        window.setContentSize(pixels, pixels)

        await window.webContents.executeJavaScript(
          'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
        )

        const capture = await window.webContents.capturePage(undefined, { stayHidden: true })
        const image = capture.resize({ width: pixels, height: pixels })
        const bitmap = image.toBitmap()
        const corners = [0, pixels - 1, pixels * (pixels - 1), pixels * pixels - 1]

        if (
          image.isEmpty() ||
          corners.some((pixel) => bitmap[pixel * 4 + 3] !== 0) ||
          bitmap[(Math.floor(pixels / 2) * pixels + Math.floor(pixels / 2)) * 4 + 3] !== 255
        ) {
          throw new Error(`Invalid transparency in ${pixels}px icon`)
        }

        const png = image.toPNG()

        await writeFile(join(iconset, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`), png)
        if (pixels === 1024) await writeFile(join(temporary, 'icon.png'), png)
      }
    }

    const traySvg = await readFile(join(resources, 'tray.svg'), 'utf8')

    await window.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(`<style>html,body{margin:0;width:100%;height:100%}svg{display:block;width:100%;height:100%}</style>${traySvg}`)}`,
    )

    for (const size of [16, 32]) {
      window.setContentSize(size, size)

      await window.webContents.executeJavaScript(
        'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
      )

      const capture = await window.webContents.capturePage(undefined, { stayHidden: true })

      await writeFile(
        join(resources, `trayTemplate${size === 32 ? '@2x' : ''}.png`),
        capture.resize({ width: size, height: size }).toPNG(),
      )
    }

    execFileSync('iconutil', ['-c', 'icns', iconset, '-o', join(temporary, 'icon.icns')])

    for (const file of ['icon.png', 'icon.icns']) {
      await copyFile(join(temporary, file), join(resources, file))
    }
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

void buildIcons().then(
  () => app.exit(0),
  (error) => {
    console.error(error)
    app.exit(1)
  },
)

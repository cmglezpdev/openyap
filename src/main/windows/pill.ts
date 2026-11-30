import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import type { Settings } from '@shared/settings'
import { background, showOverlay } from './background'
import { pillBoundsFromAnchor, pillPosition, pillSize } from './position'

const anchors = new WeakMap<BrowserWindow, { x: number; y: number }>()

export function createPill(settings: Settings): BrowserWindow {
  const position = pillPosition(
    settings.pillPosition,
    screen.getAllDisplays().map((display) => display.workArea),
    screen.getPrimaryDisplay().workArea,
  )

  const pill = new BrowserWindow({
    ...pillSize,
    ...position,
    title: 'OpenYap Pill',
    type: 'panel',
    focusable: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !background,
    },
  })

  anchors.set(pill, position)
  pill.setAlwaysOnTop(true, 'screen-saver')

  pill.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: true,
    skipTransformProcessType: true,
  })

  pill.once('ready-to-show', () => {
    showOverlay(pill)
  })

  pill.webContents.on('will-navigate', (event) => {
    event.preventDefault()
  })

  pill.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  return pill
}

export function loadPill(pill: BrowserWindow): void {
  if (!process.env.ELECTRON_RENDERER_URL) {
    void pill.loadFile(join(__dirname, '../renderer/pill/index.html'))
  } else {
    void pill.loadURL(`${process.env.ELECTRON_RENDERER_URL}/pill/index.html`)
  }
}

export function resizePill(pill: BrowserWindow, size: { width: number; height: number }): void {
  if (pill.isDestroyed()) return

  const bounds = pill.getBounds()

  if (bounds.width === size.width && bounds.height === size.height) return

  pill.setBounds(
    pillBoundsFromAnchor(
      savedPillPosition(pill),
      size,
      screen.getAllDisplays().map((display) => display.workArea),
      screen.getPrimaryDisplay().workArea,
    ),
    false,
  )
}

export function movePill(pill: BrowserWindow, position: { x: number; y: number }): void {
  const areas = screen.getAllDisplays().map((display) => display.workArea)
  const primary = screen.getPrimaryDisplay().workArea
  const anchor = pillPosition(position, areas, primary)

  anchors.set(pill, anchor)
  pill.setBounds(pillBoundsFromAnchor(anchor, pill.getBounds(), areas, primary), false)
}

export function savedPillPosition(pill: BrowserWindow) {
  const anchor = anchors.get(pill)

  if (!anchor) throw new Error('Pill position is unavailable')

  return { ...anchor }
}

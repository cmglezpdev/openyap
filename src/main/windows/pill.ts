import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import type { Settings } from '../../shared/settings'
import { pillPosition, pillSize } from './position'

export function createPill(settings: Settings): BrowserWindow {
  const position = pillPosition(settings.pillPosition, screen.getAllDisplays().map(display => display.workArea), screen.getPrimaryDisplay().workArea)
  const pill = new BrowserWindow({
    ...pillSize, ...position,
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
    },
  })
  pill.setAlwaysOnTop(true, 'screen-saver')
  pill.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  pill.once('ready-to-show', () => { pill.showInactive() })
  pill.webContents.on('will-navigate', event => { event.preventDefault() })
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
  const position = pillPosition({
    x: bounds.x + (bounds.width - size.width) / 2,
    y: bounds.y + bounds.height - size.height,
  }, screen.getAllDisplays().map(display => display.workArea), screen.getPrimaryDisplay().workArea, size)
  pill.setBounds({ ...position, ...size }, false)
}

export function savedPillPosition(pill: BrowserWindow) {
  const bounds = pill.getBounds()
  return {
    x: Math.round(bounds.x + (bounds.width - pillSize.width) / 2),
    y: bounds.y + bounds.height - pillSize.height,
  }
}

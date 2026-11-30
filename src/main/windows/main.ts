import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { APP_NAME } from '../../shared/app'
import type { AppEventPayload } from '../../shared/app-ipc'
import { sendApp } from '../app-ipc'
import { background, showWindow } from './background'

export function createMainWindow(resumeHotkeys: () => void) {
  let window: BrowserWindow | null = null
  let quitting = false
  app.on('before-quit', () => { quitting = true })
  function open(page?: AppEventPayload<'navigate'>): void {
    if (window) {
      if (page) sendApp(window, 'navigate', page)
      showWindow(window)
      return
    }
    const created = new BrowserWindow({
      width: 1000, height: 700, title: APP_NAME, backgroundColor: '#0a0a0a', show: false,
      webPreferences: { preload: join(__dirname, '../preload/app.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !background },
    })
    window = created
    created.webContents.on('will-navigate', event => { event.preventDefault() })
    created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    created.on('close', event => {
      if (quitting) return
      event.preventDefault()
      resumeHotkeys()
      if (created.isFullScreen()) {
        created.once('leave-full-screen', () => { created.hide() })
        created.setFullScreen(false)
      } else created.hide()
    })
    created.webContents.on('render-process-gone', () => { created.destroy() })
    created.once('closed', () => { window = null; resumeHotkeys() })
    created.on('blur', resumeHotkeys)
    created.webContents.on('did-start-loading', resumeHotkeys)
    created.once('ready-to-show', () => {
      if (process.env.OPENYAP_PERF === '1') {
        process.stdout.write(`OPENYAP_READY_TO_SHOW ${Date.now()}\n`, () => app.quit())
        return
      }
      showWindow(created)
    })
    if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
      void created.loadURL(`${process.env.ELECTRON_RENDERER_URL}/app/index.html${page ? `#${page}` : ''}`)
    } else void created.loadFile(join(__dirname, '../renderer/app/index.html'), { hash: page })
  }
  return { open, get: () => window }
}

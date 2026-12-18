import { join } from 'node:path'
import { app, autoUpdater, BrowserWindow } from 'electron'
import { APP_NAME } from '@shared/app'
import type { AppEventPayload } from '@shared/app-ipc'
import { sendApp } from '@main/ipc/app-ipc'
import { env } from '@main/app/env'
import { background, showWindow } from './background'
import type { SettingsStore } from '@main/storage/settings'
import { mainWindowChrome } from './main-chrome'
import { log } from '@main/app/log'

// Electron's DockHide returns early for one second after DockShow (shell/browser/browser_mac.mm).
const dockShowGuardMs = 1100

export function createMainWindow(
  resumeHotkeys: () => void,
  settings?: SettingsStore,
  onShown: () => void = () => {},
) {
  let window: BrowserWindow | null = null
  let quitting = false
  let ready = false
  let loaded = false
  let pending: AppEventPayload<'navigate'> | undefined
  let hiding = false
  let closing = false
  let dockRetry: ReturnType<typeof setTimeout> | undefined

  const hideDock = (): void => {
    if (!window?.isVisible()) app.dock?.hide()
  }

  // OpenYap lives in the menu bar: it shows in the Dock and the app switcher only while this window is visible.
  // Electron ignores a Dock hide within a second of a Dock show, so a quick close hides it again after that second.
  const visibilityChanged = (): void => {
    clearTimeout(dockRetry)
    hideDock()
    if (!window?.isVisible()) dockRetry = setTimeout(hideDock, dockShowGuardMs)
  }

  app.on('before-quit', () => {
    quitting = true
  })

  // Electron's autoUpdater, not electron-updater's: only it emits this, and without it a page with unsaved work keeps the app alive and ShipIt waits.
  autoUpdater.on('before-quit-for-update', () => {
    quitting = true
  })

  function open(page?: AppEventPayload<'navigate'>): void {
    if (window) {
      hiding = false
      closing = false
      if (!loaded) pending = page ?? pending
      else if (page) sendApp(window, 'navigate', page)
      if (ready) {
        showWindow(window)
        onShown()
        visibilityChanged()
      }

      return
    }

    const created = new BrowserWindow({
      width: 1200,
      height: 860,
      title: APP_NAME,
      minWidth: 780,
      minHeight: 540,
      ...mainWindowChrome(process.platform, settings?.get().theme ?? 'gradient'),
      show: false,
      webPreferences: {
        preload: join(__dirname, '../preload/app.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: !background,
      },
    })

    const unsubscribe = settings?.subscribe(({ theme }) => {
      const chrome = mainWindowChrome(process.platform, theme)

      created.setBackgroundColor(chrome.backgroundColor)
      if ('titleBarOverlay' in chrome) created.setTitleBarOverlay(chrome.titleBarOverlay)
    })

    created.once('closed', () => unsubscribe?.())
    window = created
    ready = false
    loaded = false
    pending = undefined
    hiding = false
    closing = false

    created.webContents.on('ipc-message-sync', (event, channel) => {
      if (channel !== 'openyap:app:appearance') return

      event.returnValue =
        event.senderFrame === created.webContents.mainFrame
          ? {
              theme: settings?.get().theme ?? 'gradient',
              sidebarOpen: settings?.get().sidebarOpen ?? true,
            }
          : null
    })

    created.webContents.on('will-navigate', (event) => {
      event.preventDefault()
    })

    created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

    created.on('close', (event) => {
      if (quitting) return

      resumeHotkeys()

      if (created.isFullScreen()) {
        event.preventDefault()
        hiding = true
        created.setFullScreen(false)

        return
      }

      closing = true
    })

    created.on('leave-full-screen', () => {
      if (!hiding) return

      hiding = false
      created.close()
    })

    // A page with unsaved work blocks the close with beforeunload, so the window hides and keeps it.
    created.webContents.on('will-prevent-unload', (event) => {
      if (quitting) {
        event.preventDefault()

        return
      }

      if (!closing) return

      closing = false
      created.hide()
      visibilityChanged()
    })

    created.webContents.once('did-finish-load', () => {
      loaded = true
      if (pending) sendApp(created, 'navigate', pending)
    })

    created.webContents.on('render-process-gone', () => {
      created.destroy()
    })

    created.on('show', visibilityChanged)
    created.on('hide', visibilityChanged)

    created.once('closed', () => {
      window = null
      resumeHotkeys()
      visibilityChanged()
    })

    created.on('blur', resumeHotkeys)
    created.webContents.on('did-start-loading', resumeHotkeys)

    created.once('ready-to-show', () => {
      ready = true

      if (env.OPENYAP_PERF === '1') {
        process.stdout.write(`OPENYAP_READY_TO_SHOW ${Date.now()}\n`, () => app.quit())

        return
      }

      showWindow(created)
      onShown()
      visibilityChanged()
    })

    const loadFailed = (error: unknown): void => {
      if (quitting || created.isDestroyed()) return

      log.error('Loading the main window failed', error)
      created.destroy()
    }

    const devServer = env.ELECTRON_RENDERER_URL

    if (devServer) {
      void created.loadURL(`${devServer}/app/index.html${page ? `#${page}` : ''}`).catch(loadFailed)
    } else
      void created
        .loadFile(join(__dirname, '../renderer/app/index.html'), { hash: page })
        .catch(loadFailed)
  }

  return {
    open,
    get: () => window,
  }
}

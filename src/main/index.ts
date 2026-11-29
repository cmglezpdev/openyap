import { createPlatform } from './platform/select'
import { join } from 'node:path'
import { app, BrowserWindow, clipboard, nativeTheme } from 'electron'
import { APP_NAME } from '../shared/app'
import { registerAppIpc, sendApp } from './app-ipc'
import { createAppHandlers, pruneUnusedKeys } from './app-handlers'
import { providers } from './providers'
import { connectCapture } from './capture'
import { createHotkeyConfig } from './hotkey-config'
import { createSecretStore } from './secrets/store'
import { safeStorageCipher } from './secrets/safe-storage'
import { openDatabase } from './storage/database'
import { createHistory } from './storage/history'
import { createSettingsStore } from './storage/settings'
import { background, showWindow, startInBackground } from './windows/background'
import { createPill, loadPill } from './windows/pill'

let mainWindow: BrowserWindow | null = null

function createWindow(resumeHotkeys: () => void): void {
  const window = new BrowserWindow({
    width: 1000,
    height: 700,
    title: APP_NAME,
    backgroundColor: '#0a0a0a',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/app.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !background,
    },
  })

  window.webContents.on('will-navigate', event => { event.preventDefault() })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow = window
  window.once('closed', () => {
    mainWindow = null
    resumeHotkeys()
  })
  window.on('blur', resumeHotkeys)
  window.webContents.on('did-start-loading', resumeHotkeys)
  window.once('ready-to-show', () => {
    if (process.env.OPENYAP_PERF === '1') {
      process.stdout.write(`OPENYAP_READY_TO_SHOW ${Date.now()}\n`, () => app.quit())
      return
    }
    showWindow(window)
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/app/index.html`)
  } else {
    void window.loadFile(join(__dirname, '../renderer/app/index.html'))
  }
}

startInBackground()

void app.whenReady().then(async () => {
  if (!app.isPackaged) app.dock?.setIcon(join(app.getAppPath(), 'resources/icon.png'))
  nativeTheme.themeSource = 'dark'
  const userData = app.getPath('userData')
  const settings = await createSettingsStore(userData)
  const platform = createPlatform(() => settings.get().projectRules)
  app.once('will-quit', platform.dispose)
  const database = openDatabase(userData)
  const history = createHistory(database)
  const pill = createPill(settings.get())
  const secrets = createSecretStore({ directory: userData, cipher: safeStorageCipher })
  await secrets.migrateBindings(settings.get().models).catch(error => { console.error('Migrating key bindings failed', error) })
  await pruneUnusedKeys(settings, secrets).catch(error => { console.error('Pruning unused keys failed', error) })
  const hotkeys = createHotkeyConfig({ settings, platform })
  const resumeHotkeys = (): void => { hotkeys.suspend(false) }
  const { actions } = connectCapture(pill, userData, settings, secrets, () => {
    if (!mainWindow) createWindow(resumeHotkeys)
    if (mainWindow) showWindow(mainWindow)
  }, platform, history, () => { database.close() })
  loadPill(pill)
  registerAppIpc(() => mainWindow, createAppHandlers({ settings, secrets, providers, platform, hotkeys, history, actions, copyText: text => clipboard.writeText(text) }))
  const historyChanged = (): void => { sendApp(mainWindow, 'historyChanged', undefined) }
  history.subscribe(historyChanged)
  actions.subscribe(historyChanged)
  createWindow(resumeHotkeys)
  app.on('activate', () => {
    if (!mainWindow) createWindow(resumeHotkeys)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

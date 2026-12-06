import { getMicrophone, requestMicrophone } from './platform/macos'
import { createPlatform } from './platform/select'
import { join } from 'node:path'
import { app, clipboard, nativeTheme, shell } from 'electron'
import { registerAppIpc, sendApp } from './ipc/app-ipc'
import { createHistoryManagement } from './history/management'
import { recordingPath, removeReleasedAudio } from './history/audio-files'
import { createAppHandlers } from './ipc/app-handlers'
import { providers } from './providers'
import { connectCapture } from './capture/capture'
import { createPageHotkeys } from './hotkeys/pages'
import { createHotkeyConfig } from './hotkeys/config'
import { createSecretStore } from './secrets/store'
import { safeStorageCipher } from './secrets/safe-storage'
import { openDatabase } from './storage/database'
import { createUsage } from './storage/usage'
import { createHistory } from './storage/history'
import { createSettingsStore } from './storage/settings'
import { createPill, loadPill } from './windows/pill'
import { createMainWindow } from './windows/main'
import { installPermissions } from './app/permissions'
import { createTray } from './windows/tray'
import { createApplicationMenu } from './windows/application-menu'
import { createUpdater } from './updates/updater'
import { createLoginItem } from './app/login-item'
import { createTelemetry } from './telemetry/telemetry'
import { env, posthogKey } from './app/env'

app.dock?.hide()

void app.whenReady().then(async () => {
  if (!app.isPackaged) app.dock?.setIcon(join(app.getAppPath(), 'resources/icon.png'))

  nativeTheme.themeSource = 'dark'

  const userData = app.getPath('userData')
  const config = env.OPENYAP_CONFIG_DIR ?? userData
  const settings = await createSettingsStore(config)
  const loginItem = createLoginItem()
  const platform = createPlatform(() => settings.get().projectRules)

  app.once('will-quit', platform.dispose)

  const { db: database, warning: historyWarning } = openDatabase(userData)
  const history = createHistory(database)
  const usage = createUsage(database)

  const sendsUsage = app.isPackaged && posthogKey !== ''

  const telemetry = createTelemetry({
    db: database,
    settings,
    version: app.getVersion(),
    key: posthogKey,
    enabled: sendsUsage,
  })

  let telemetryTimer: ReturnType<typeof setTimeout> | undefined

  if (sendsUsage) {
    const sendUsage = (): void => {
      void telemetry.flush()
      telemetryTimer = setTimeout(sendUsage, 60 * 60 * 1000)
    }

    telemetryTimer = setTimeout(sendUsage, 60 * 1000)
  }

  app.once('will-quit', () => {
    clearTimeout(telemetryTimer)
  })

  void removeReleasedAudio(join(userData, 'recordings'), history).catch((error) => {
    console.error('Removing released recordings failed', error)
  })

  const pill = createPill(settings.get())
  const secrets = createSecretStore({ directory: config, cipher: safeStorageCipher })

  await secrets.migrateBindings(settings.get().models).catch((error) => {
    console.error('Migrating key bindings failed', error)
  })

  const hotkeys = createHotkeyConfig({ settings, platform })

  const resumeHotkeys = (): void => {
    hotkeys.suspend(false)
  }

  const main = createMainWindow(resumeHotkeys, settings, () => updater.dashboardOpened())

  installPermissions(pill, main.get)

  const { dictation, actions, toggle } = connectCapture(
    pill,
    userData,
    settings,
    secrets,
    () => {
      main.open('speech')
    },
    platform,
    history,
    usage,
    () => {
      historyManagement.flush()
      database.close()
    },
    () => updater.finishQuit(),
  )

  const updater = createUpdater({
    dictation,
    publish: (state) => sendApp(main.get(), 'update', state),
  })

  dictation.subscribe((state) => {
    hotkeys.setRecording(state.sessions.some((session) => session.state === 'recording'))
  })

  const historyManagement = createHistoryManagement({
    history,
    usage,
    actions,
    recordingPath: (id) => recordingPath(join(userData, 'recordings'), id),
    showItemInFolder: shell.showItemInFolder,
  })

  app.once('before-quit', historyManagement.flush)

  createApplicationMenu(main)
  createTray({ dictation, toggle, main, settings })

  const offPageHotkeys = createPageHotkeys({ platform, main })

  app.once('will-quit', offPageHotkeys)
  loadPill(pill)

  registerAppIpc(
    main.get,
    createAppHandlers({
      settings,
      loginItem,
      telemetry,
      secrets,
      providers,
      microphone: { get: getMicrophone, request: requestMicrophone },
      toggleDictation: toggle,
      platform,
      hotkeys,
      history,
      historyWarning,
      historyManagement,
      usage,
      actions,
      updater,
      version: app.getVersion(),
      openExternal: (url) => shell.openExternal(url),
      copyText: (text) => clipboard.writeText(text),
    }),
  )

  const historyChanged = (): void => {
    sendApp(main.get(), 'historyChanged', undefined)
  }

  const usageChanged = (): void => {
    sendApp(main.get(), 'usageChanged', undefined)
  }

  settings.subscribe(({ pillPosition }) => {
    sendApp(
      main.get(),
      'pillPositionChanged',
      typeof pillPosition === 'string' ? pillPosition : 'custom',
    )
  })

  usage.subscribe(usageChanged)
  history.subscribe(usageChanged)
  history.subscribe(historyChanged)
  actions.subscribe(historyChanged)

  if (loginItem.openedAtLogin()) updater.checkForUpdate()
  else main.open()

  app.on('activate', () => {
    main.open()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

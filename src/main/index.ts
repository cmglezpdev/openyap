import { getMicrophone, requestMicrophone } from './platform/macos'
import { createPlatform } from './platform/select'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, clipboard, nativeTheme, shell } from 'electron'
import { registerAppIpc, sendApp } from './ipc/app-ipc'
import { createHistoryManagement } from './history/management'
import { recordingPath, removeReleasedAudio } from './history/audio-files'
import { startAudioRetention } from './history/audio-retention'
import { createAppHandlers } from './ipc/app-handlers'
import { providers } from './providers'
import { connectCapture } from './capture/capture'
import { createDictation } from './dictation/dictation'
import { createHistoryActions } from './history/actions'
import { createPipeline } from './models/pipeline'
import { createSavedModels } from './models/saved-models'
import { systemClipboard } from './platform/clipboard'
import { createDeliverer } from './platform/deliverer'
import { shutDown, shutdownTimeouts } from './app/shutdown'
import type { SessionId } from '@shared/session'
import { createPageHotkeys } from './hotkeys/pages'
import { createHotkeyConfig } from './hotkeys/config'
import { createSecretStore } from './secrets/store'
import { safeStorageCipher } from './secrets/safe-storage'
import { openDatabase } from './storage/database'
import { createUsage } from './storage/usage'
import { createHistory, recordHistory } from './storage/history'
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
import { failStartup } from './app/startup-failure'
import { log, openLog } from './app/log'
import { logCrashes } from './app/log-crashes'
import { logSessions } from './app/log-sessions'

app.dock?.hide()
logCrashes()

const started = app.whenReady().then(async () => {
  if (!app.isPackaged) app.dock?.setIcon(join(app.getAppPath(), 'resources/icon.png'))

  nativeTheme.themeSource = 'dark'

  const userData = app.getPath('userData')
  const config = env.OPENYAP_CONFIG_DIR ?? userData
  const logs = join(config, 'logs')

  openLog(logs, app.getVersion())

  log.info('OpenYap started', {
    electron: process.versions.electron,
    os: process.getSystemVersion(),
    arch: process.arch,
    packaged: app.isPackaged,
  })

  const settings = await createSettingsStore(config)
  const loginItem = createLoginItem()
  const platform = createPlatform(() => settings.get().projectRules)

  app.once('will-quit', platform.dispose)

  const { db: database, warning: historyWarning } = openDatabase(config)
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

  const recordings = join(config, 'recordings')
  const pathOf = (id: SessionId): string => recordingPath(recordings, id)

  void removeReleasedAudio(recordings, history).catch((error) => {
    log.error('Removing released recordings failed', error)
  })

  const pill = createPill(settings.get())
  const secrets = createSecretStore({ directory: config, cipher: safeStorageCipher })

  await secrets.migrateBindings(settings.get().models).catch((error) => {
    log.error('Migrating key bindings failed', error)
  })

  const hotkeys = createHotkeyConfig({ settings, platform })

  const resumeHotkeys = (): void => {
    hotkeys.suspend(false)
  }

  const main = createMainWindow(resumeHotkeys, settings, () => updater.dashboardOpened())

  installPermissions(pill, main.get)

  const pipeline = createPipeline({
    settings,
    secrets,
    readFile,
    providers,
    recordUsage: usage.record,
  })

  const savedModels = createSavedModels({ settings, secrets })
  const deliver = createDeliverer({ platform, clipboard: systemClipboard() })
  const dictation = createDictation({ ...pipeline, deliver })
  const offHistory = recordHistory(dictation, history)

  logSessions(dictation)

  const actions = createHistoryActions({ history, pipeline, settings, recordingPath: pathOf })

  const capture = connectCapture({
    pill,
    recordings,
    settings,
    platform,
    history,
    usage,
    dictation,
    deliver,
    openSpeech() {
      main.open('speech')
    },
  })

  app.once('before-quit', (event) => {
    event.preventDefault()

    // Electron records the cancelled quit when this event returns. A quit that the last step starts
    // before then is forgotten, and the app stays open without windows. So shut down in a later task.
    setImmediate(() => {
      void shutDown({
        drain: [...capture.drain, dictation.close],
        steps: [
          offHistory,
          () => stopAudioRetention(),
          () => {
            historyManagement.flush()
            database.close()
          },
          settings.flush,
          () => updater.finishQuit(),
        ],
        timeout: shutdownTimeouts.drainMs,
      })
    })
  })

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
    recordingPath: pathOf,
    showItemInFolder: shell.showItemInFolder,
  })

  app.once('before-quit', historyManagement.flush)

  const stopAudioRetention = startAudioRetention(settings, historyManagement)

  createApplicationMenu(main, () => {
    void shell.openPath(logs)
  })

  createTray({ dictation, toggle: capture.toggle, main, settings })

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
      pipeline,
      savedModels,
      microphone: { get: getMicrophone, request: requestMicrophone },
      toggleDictation: capture.toggle,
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

  const usageChanged = (sessionId?: SessionId): void => {
    const window = main.get()

    if (!window) return

    const entries = sessionId === undefined ? null : usage.list(sessionId)

    if (entries === null || entries.length) sendApp(window, 'usageChanged', entries)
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

void started.catch(failStartup)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

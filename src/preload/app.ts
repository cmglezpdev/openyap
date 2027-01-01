import { contextBridge, ipcRenderer } from 'electron'
import { appChannel } from '@shared/app-channel'
import { bufferLatest } from './latest'
import type {
  AppEvent,
  AppEventPayload,
  OpenYapApp,
  Reply,
  Request,
  RequestInput,
  RequestOutput,
} from '@shared/app-ipc'

function request<K extends Request>(name: K) {
  return (input?: RequestInput<K>): Promise<Reply<RequestOutput<K>>> =>
    ipcRenderer.invoke(appChannel(name), input)
}

function subscribe<K extends AppEvent>(name: K) {
  return (listener: (payload: AppEventPayload<K>) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: AppEventPayload<K>): void => {
      listener(payload)
    }

    ipcRenderer.on(appChannel(name), handler)

    return () => {
      ipcRenderer.removeListener(appChannel(name), handler)
    }
  }
}

contextBridge.exposeInMainWorld('openyapApp', {
  openLink: request('openLink'),
  openRelease: request('openRelease'),
  getUpdate: request('getUpdate'),
  checkForUpdate: request('checkForUpdate'),
  installUpdate: request('installUpdate'),
  onUpdate: subscribe('update'),
  getSettings: request('getSettings'),
  getMicrophone: request('getMicrophone'),
  requestMicrophone: request('requestMicrophone'),
  toggleDictation: request('toggleDictation'),
  getAccessibility: request('getAccessibility'),
  requestAccessibility: request('requestAccessibility'),
  checkKey: request('checkKey'),
  addKey: request('addKey'),
  renameKey: request('renameKey'),
  replaceKey: request('replaceKey'),
  deleteKey: request('deleteKey'),
  restoreKey: request('restoreKey'),
  testCleanup: request('testCleanup'),
  transcribeSample: request('transcribeSample'),
  saveModelConfig: request('saveModelConfig'),
  saveHotkeys: request('saveHotkeys'),
  saveMicrophone: request('saveMicrophone'),
  saveRecordingSound: request('saveRecordingSound'),
  savePauseMedia: request('savePauseMedia'),
  saveAudioRetention: request('saveAudioRetention'),
  saveKeepCancelled: request('saveKeepCancelled'),
  saveOpenAtLogin: request('saveOpenAtLogin'),
  saveTelemetry: request('saveTelemetry'),
  getTelemetryPreview: request('getTelemetryPreview'),
  savePillPosition: request('savePillPosition'),
  saveNotchLayout: request('saveNotchLayout'),
  saveHideIdlePill: request('saveHideIdlePill'),
  saveTheme: request('saveTheme'),
  saveSidebarOpen: request('saveSidebarOpen'),
  suspendHotkeys: request('suspendHotkeys'),
  listModels: request('listModels'),
  saveCleanupPrompt: request('saveCleanupPrompt'),
  saveDictionary: request('saveDictionary'),
  saveProjectRules: request('saveProjectRules'),
  listHistory: request('listHistory'),
  listHistoryFilters: request('listHistoryFilters'),
  historyStorage: request('historyStorage'),
  deleteHistoryEntry: request('deleteHistoryEntry'),
  undoDeleteHistoryEntry: request('undoDeleteHistoryEntry'),
  clearHistory: request('clearHistory'),
  deleteHistoryAudio: request('deleteHistoryAudio'),
  revealHistoryAudio: request('revealHistoryAudio'),

  listUsage: request('listUsage'),
  onUsageChanged: subscribe('usageChanged'),
  onPillPositionChanged: subscribe('pillPositionChanged'),
  listDictatedApps: request('listDictatedApps'),
  runHistoryAction: request('runHistoryAction'),
  copyHistoryText: request('copyHistoryText'),
  onHistoryChanged: subscribe('historyChanged'),
  onNavigate: bufferLatest(subscribe('navigate')),
} satisfies OpenYapApp)

// Apply launch settings at the first document element, before any visible paint.
if (typeof document !== 'undefined') {
  const appearance = () => {
    const html = document.documentElement

    if (!html) return false

    const appearance: unknown = ipcRenderer.sendSync('openyap:app:appearance')

    const theme =
      appearance && typeof appearance === 'object' && 'theme' in appearance
        ? appearance.theme
        : 'gradient'

    html.dataset.theme = theme === 'graphite' || theme === 'noise' ? theme : 'gradient'
    html.dataset.platform = process.platform

    html.dataset.sidebarOpen = String(
      !(
        appearance &&
        typeof appearance === 'object' &&
        'sidebarOpen' in appearance &&
        appearance.sidebarOpen === false
      ),
    )

    return true
  }

  if (!appearance()) {
    const observer = new MutationObserver(() => {
      if (appearance()) observer.disconnect()
    })

    observer.observe(document, { childList: true })
  }
}

import { contextBridge, ipcRenderer } from 'electron'
import { appChannel } from '../shared/app-channel'
import type { OpenYapApp, Reply, Request, RequestInput, RequestOutput } from '../shared/app-ipc'

function request<K extends Request>(name: K) {
  return (input?: RequestInput<K>): Promise<Reply<RequestOutput<K>>> => ipcRenderer.invoke(appChannel(name), input)
}

contextBridge.exposeInMainWorld('openyapApp', {
  getSettings: request('getSettings'),
  getAccessibility: request('getAccessibility'),
  requestAccessibility: request('requestAccessibility'),
  addKey: request('addKey'),
  saveModelConfig: request('saveModelConfig'),
  saveHotkeys: request('saveHotkeys'),
  saveRecordingSound: request('saveRecordingSound'),
  savePauseMedia: request('savePauseMedia'),
  suspendHotkeys: request('suspendHotkeys'),
  listModels: request('listModels'),
} satisfies OpenYapApp)

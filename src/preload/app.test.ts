import { EventEmitter } from 'node:events'
import { expect, test, vi } from 'vitest'
import type { OpenYapApp } from '@shared/app-ipc'

const state = vi.hoisted((): { bridge: OpenYapApp | undefined } => ({ bridge: undefined }))
const emitter = new EventEmitter()

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld(_name: string, bridge: OpenYapApp) {
      state.bridge = bridge
    },
  },
  ipcRenderer: {
    on: (...args: Parameters<typeof emitter.on>) => emitter.on(...args),
    removeListener: (...args: Parameters<typeof emitter.removeListener>) =>
      emitter.removeListener(...args),
    invoke: vi.fn(async () => ({ ok: true, value: undefined })),
  },
}))

test('app preload subscribes to history and navigation events and each unsubscribe removes its own listener', async () => {
  await import('./app')

  const api = state.bridge

  if (!api) throw new Error('App bridge missing')

  const changed = vi.fn()
  const navigation = vi.fn()
  const offChanged = api.onHistoryChanged(changed)
  const offNavigate = api.onNavigate(navigation)

  emitter.emit('openyap:app:historyChanged', {})
  emitter.emit('openyap:app:navigate', {}, 'history')
  expect(changed).toHaveBeenCalledExactlyOnceWith(undefined)
  expect(navigation).toHaveBeenCalledExactlyOnceWith('history')
  offChanged()
  emitter.emit('openyap:app:historyChanged', {})
  emitter.emit('openyap:app:navigate', {}, 'dictionary')
  expect(changed).toHaveBeenCalledTimes(1)
  expect(navigation).toHaveBeenCalledTimes(2)
  offNavigate()
  emitter.emit('openyap:app:navigate', {}, 'settings')
  expect(navigation).toHaveBeenCalledTimes(2)

  const late = vi.fn()

  api.onNavigate(late)
  expect(late).toHaveBeenCalledExactlyOnceWith('settings')
  expect(emitter.listenerCount('openyap:app:historyChanged')).toBe(0)
})

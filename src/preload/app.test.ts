import { EventEmitter } from 'node:events'
import { expect, test, vi } from 'vitest'
import type { OpenYapApp } from '@shared/app-ipc'
import { ipcRenderer } from 'electron'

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

test('updater requests use their own channels and update listeners unsubscribe independently', async () => {
  await import('./app')

  const api = state.bridge

  if (!api) throw new Error('App bridge missing')

  await api.getUpdate()
  await api.checkForUpdate()
  await api.installUpdate()
  for (const name of ['getUpdate', 'checkForUpdate', 'installUpdate'])
    expect(ipcRenderer.invoke).toHaveBeenCalledWith(`openyap:app:${name}`, undefined)

  const first = vi.fn()
  const second = vi.fn()
  const offFirst = api.onUpdate(first)
  const offSecond = api.onUpdate(second)
  const update = { kind: 'idle', checkedAt: 123 }

  emitter.emit('openyap:app:update', {}, update)
  expect(first).toHaveBeenCalledExactlyOnceWith(update)
  expect(second).toHaveBeenCalledExactlyOnceWith(update)
  offFirst()
  emitter.emit('openyap:app:update', {}, { kind: 'checking' })
  expect(first).toHaveBeenCalledTimes(1)
  expect(second).toHaveBeenCalledTimes(2)
  offSecond()
  expect(emitter.listenerCount('openyap:app:update')).toBe(0)
})

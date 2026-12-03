import { EventEmitter } from 'node:events'
import { beforeEach, expect, test, vi } from 'vitest'

const electron = vi.hoisted(
  (): {
    windows: FakeWindow[]
    app: EventEmitter | null
    updater: EventEmitter | null
    load: () => Promise<void>
  } => ({
    windows: [],
    app: null,
    updater: null,
    load: async () => {},
  }),
)

type FakeWindow = EventEmitter & {
  webContents: EventEmitter & { send: ReturnType<typeof vi.fn> }
  visible: boolean
  fullScreen: boolean
  shows: number
  destroyed: boolean
  close(): void
}

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  const app = Object.assign(new EventEmitter(), { isPackaged: true, quit() {} })

  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { send: vi.fn(), setWindowOpenHandler() {} })
    visible = false
    fullScreen = false
    shows = 0
    destroyed = false
    constructor() {
      super()
      electron.windows.push(this)
    }

    show() {
      this.visible = true
      this.shows++
    }

    showInactive() {
      this.show()
    }

    focus() {}
    hide() {
      this.visible = false
    }

    isFullScreen() {
      return this.fullScreen
    }

    setFullScreen(value: boolean) {
      this.fullScreen = value
    }

    isDestroyed() {
      return this.destroyed
    }

    destroy() {
      this.destroyed = true
      this.emit('closed')
    }

    loadFile() {
      return electron.load()
    }

    loadURL() {
      return electron.load()
    }

    close() {
      this.emit('close', { preventDefault() {} })
    }
  }

  electron.app = app

  electron.updater = new EventEmitter()

  return { app, BrowserWindow, autoUpdater: electron.updater }
})

const { createMainWindow } = await import('./main')

beforeEach(() => {
  electron.windows.length = 0
  electron.load = async () => {}
  electron.app?.removeAllListeners()
  electron.updater?.removeAllListeners()
})

function opened() {
  const main = createMainWindow(() => {})

  main.open()

  const window = electron.windows[0]

  if (!window) throw new Error('No window was created')

  return {
    main,
    window,
    navigations: () => window.webContents.send.mock.calls.map((call) => call[1]),
  }
}

function loaded() {
  const result = opened()

  result.window.emit('ready-to-show')
  result.window.webContents.emit('did-finish-load')

  return result
}

test('pages requested while the window loads stay hidden, and the last one is sent once it has loaded', () => {
  const { main, window, navigations } = opened()

  main.open('history')
  main.open('settings')
  main.open()
  expect(window.visible).toBe(false)
  expect(navigations()).toEqual([])
  window.emit('ready-to-show')
  expect(window.visible).toBe(true)
  window.webContents.emit('did-finish-load')
  expect(navigations()).toEqual(['settings'])
  main.open('history')
  expect(navigations()).toEqual(['settings', 'history'])
  expect(electron.windows).toHaveLength(1)
})

test('a window closed after its first paint but before it loaded opens again', () => {
  const { main, window, navigations } = opened()

  window.emit('ready-to-show')
  window.close()
  main.open('history')
  expect(window.visible).toBe(true)
  window.webContents.emit('did-finish-load')
  expect(navigations()).toEqual(['history'])
})

test('a window that fails to load is replaced on the next open', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})

  electron.load = async () => {
    throw new Error('ERR_FILE_NOT_FOUND')
  }

  const { main, window } = opened()

  await vi.waitFor(() => expect(window.destroyed).toBe(true))
  expect(error).toHaveBeenCalledOnce()
  expect(main.get()).toBeNull()
  electron.load = async () => {}
  main.open('settings')

  const replacement = electron.windows[1]

  replacement?.emit('ready-to-show')
  expect(replacement?.visible).toBe(true)
  error.mockRestore()
})

test('closing hides the window, and closing from full screen hides it only after full screen ends', () => {
  const { main, window } = loaded()

  window.close()
  expect(window.visible).toBe(false)
  main.open()
  window.fullScreen = true
  window.close()
  expect(window.visible).toBe(true)
  window.emit('leave-full-screen')
  expect(window.visible).toBe(false)
  expect(main.get()).toBe(window)
})

test('opening the window while full screen is ending keeps it open', () => {
  const { main, window } = loaded()

  window.fullScreen = true
  window.close()
  main.open('settings')
  window.emit('leave-full-screen')
  expect(window.visible).toBe(true)
})

test('closing again while full screen is still ending hides the window, and leaving full screen by hand does not', () => {
  const { main, window } = loaded()

  window.fullScreen = true
  window.close()
  main.open()
  window.fullScreen = true
  window.close()
  window.emit('leave-full-screen')
  expect(window.visible).toBe(false)
  main.open()
  window.emit('leave-full-screen')
  expect(window.visible).toBe(true)
})

test('dashboard shows notify the updater and native before-quit-for-update lets the window close', () => {
  const shown = vi.fn()
  const main = createMainWindow(() => {}, undefined, shown)

  main.open()

  const window = electron.windows[0]

  if (!window) throw new Error('No window was created')

  expect(shown).not.toHaveBeenCalled()
  window.emit('ready-to-show')
  expect(shown).toHaveBeenCalledTimes(1)
  window.close()
  main.open()
  expect(shown).toHaveBeenCalledTimes(2)

  const preventDefault = vi.fn()

  electron.updater?.emit('before-quit-for-update')
  window.emit('close', { preventDefault })
  expect(preventDefault).not.toHaveBeenCalled()
})

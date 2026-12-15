import { EventEmitter } from 'node:events'
import { beforeEach, expect, test, vi } from 'vitest'

const electron = vi.hoisted(
  (): {
    windows: FakeWindow[]
    app: (EventEmitter & { dock: { isVisible(): boolean; reset(): void } }) | null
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
  webContents: EventEmitter & { send: ReturnType<typeof vi.fn>; unsaved: boolean }
  page: string | undefined
  visible: boolean
  fullScreen: boolean
  shows: number
  destroyed: boolean
  close(): void
}

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  // The Dock follows Electron on macOS: a hide within one second of a show does nothing.
  let shownAt = -Infinity
  let dockVisible = false

  const dock = {
    show() {
      shownAt = Date.now()
      dockVisible = true

      return Promise.resolve()
    },
    hide() {
      if (Date.now() - shownAt >= 1000) dockVisible = false
    },
    isVisible: () => dockVisible,
    reset() {
      shownAt = -Infinity
      dockVisible = false
    },
  }

  const app = Object.assign(new EventEmitter(), { isPackaged: true, quit() {}, dock })

  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), {
      send: vi.fn(),
      setWindowOpenHandler() {},
      // The page's beforeunload cancels the unload.
      unsaved: false,
    })

    page: string | undefined
    visible = false
    fullScreen = false
    shows = 0
    destroyed = false
    constructor() {
      super()
      electron.windows.push(this)
    }

    show() {
      const hidden = !this.visible

      this.visible = true
      this.shows++
      if (hidden) this.emit('show')
    }

    showInactive() {
      this.show()
    }

    focus() {}
    hide() {
      const shown = this.visible

      this.visible = false
      if (shown) this.emit('hide')
    }

    isVisible() {
      return this.visible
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

    loadFile(_path: string, options?: { hash?: string }) {
      this.page = options?.hash

      return electron.load()
    }

    loadURL() {
      return electron.load()
    }

    // Electron runs beforeunload after an unprevented close, and destroys the window unless the page cancels the unload.
    close() {
      let kept = false

      this.emit('close', {
        preventDefault() {
          kept = true
        },
      })

      if (kept) return

      if (this.webContents.unsaved) {
        let unload = false

        this.webContents.emit('will-prevent-unload', {
          preventDefault() {
            unload = true
          },
        })

        if (!unload) return
      }

      this.visible = false
      this.destroy()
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
  electron.app?.dock.reset()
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

test('closing destroys the window, the next open builds one on the requested page, and full screen ends first', () => {
  const { main, window } = loaded()

  window.close()
  expect(window.destroyed).toBe(true)
  expect(main.get()).toBeNull()
  main.open('history')

  const reopened = electron.windows[1]

  if (!reopened) throw new Error('No window was built')

  expect(reopened.page).toBe('history')
  reopened.emit('ready-to-show')
  expect(reopened.visible).toBe(true)
  reopened.fullScreen = true
  reopened.close()
  expect(reopened.destroyed).toBe(false)
  reopened.emit('leave-full-screen')
  expect(reopened.destroyed).toBe(true)
  expect(main.get()).toBeNull()
})

test('a page with unsaved work hides the window on close and keeps it for the next open, until the app quits', () => {
  const { main, window, navigations } = loaded()

  window.webContents.unsaved = true
  window.close()
  expect(window.visible).toBe(false)
  expect(main.get()).toBe(window)
  main.open('settings')
  expect(window.visible).toBe(true)
  expect(navigations()).toEqual(['settings'])
  window.fullScreen = true
  window.close()
  window.emit('leave-full-screen')
  expect(window.visible).toBe(false)
  expect(main.get()).toBe(window)
  electron.app?.emit('before-quit')
  window.close()
  expect(window.destroyed).toBe(true)
  expect(electron.windows).toHaveLength(1)
})

test('opening the window while full screen is ending keeps it open', () => {
  const { main, window } = loaded()

  window.fullScreen = true
  window.close()
  main.open('settings')
  window.emit('leave-full-screen')
  expect(window.visible).toBe(true)
})

test('closing again while full screen is still ending closes the window, and leaving full screen by hand does not', () => {
  const { main, window } = loaded()

  window.emit('leave-full-screen')
  expect(window.destroyed).toBe(false)
  window.fullScreen = true
  window.close()
  main.open()
  window.fullScreen = true
  window.close()
  window.emit('leave-full-screen')
  expect(window.destroyed).toBe(true)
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
  window.webContents.unsaved = true
  window.close()
  main.open()
  expect(shown).toHaveBeenCalledTimes(2)
  electron.updater?.emit('before-quit-for-update')
  window.close()
  expect(window.destroyed).toBe(true)
})

test('the Dock shows while the window is open and hides again when it closes within a second', () => {
  vi.useFakeTimers()

  try {
    const { main, window } = loaded()
    const dock = electron.app?.dock

    expect(dock?.isVisible()).toBe(true)
    vi.advanceTimersByTime(200)
    window.close()
    expect(dock?.isVisible()).toBe(true)
    vi.advanceTimersByTime(1100)
    expect(dock?.isVisible()).toBe(false)
    main.open()
    electron.windows[1]?.emit('ready-to-show')
    vi.advanceTimersByTime(200)
    electron.windows[1]?.close()
    main.open()
    electron.windows[2]?.emit('ready-to-show')
    vi.advanceTimersByTime(2000)
    expect(dock?.isVisible()).toBe(true)
  } finally {
    vi.useRealTimers()
  }
})

// A docked or dragged pill follows a display change. Real modules: connectCapture, createPill,
// pillPosition, the controller, the dictation, the stores. Only Electron and the macOS helper are faked.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'

type Rect = { x: number; y: number; width: number; height: number }
type Display = { id: number; bounds: Rect; workArea: Rect }

const fake = vi.hoisted(() => ({
  displays: [] as Display[],
  screen: null as unknown as import('node:events').EventEmitter,
  ipc: new Map<string, (event: unknown, payload?: unknown) => void>(),
}))

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')

  const screen = Object.assign(new EventEmitter(), {
    getPrimaryDisplay: () => fake.displays[0],
    getAllDisplays: () => fake.displays,
  })

  fake.screen = screen

  class BrowserWindow extends EventEmitter {
    bounds: Rect

    webContents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      send() {},
      setWindowOpenHandler() {},
    })

    constructor(options: Rect) {
      super()
      this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height }
    }

    setIgnoreMouseEvents() {}

    setAlwaysOnTop() {}

    setVisibleOnAllWorkspaces() {}

    showInactive() {}

    setOpacity() {}

    isDestroyed() {
      return false
    }

    getBounds() {
      return { ...this.bounds }
    }

    setBounds(bounds: Rect) {
      this.bounds = { ...bounds }
    }

    loadFile() {
      return Promise.resolve()
    }

    loadURL() {
      return Promise.resolve()
    }
  }

  return {
    app: { isPackaged: false, dock: undefined, getPath: () => tmpdir() },
    screen,
    BrowserWindow,
    ipcMain: {
      on(channel: string, handler: (event: unknown, payload?: unknown) => void) {
        fake.ipc.set(channel, handler)
      },
      removeListener() {},
    },
  }
})

const { createPill } = await import('@main/windows/pill')
const { pillPosition } = await import('@main/windows/position')
const { connectCapture } = await import('./capture')
const { createDictation } = await import('@main/dictation/dictation')
const { createSettingsStore } = await import('@main/storage/settings')
const { openDatabase } = await import('@main/storage/database')
const { createHistory } = await import('@main/storage/history')
const { createUsage } = await import('@main/storage/usage')

const laptop = (x: number, y: number): Display => ({
  id: 1,
  bounds: { x, y, width: 1440, height: 900 },
  workArea: { x, y: y + 25, width: 1440, height: 875 },
})

const external: Display = {
  id: 2,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  workArea: { x: 0, y: 25, width: 1920, height: 1055 },
}

const disposals: (() => void | Promise<void>)[] = []

afterEach(async () => {
  for (const dispose of disposals.splice(0).reverse()) await dispose()
})

async function launch(pillPosition: Parameters<typeof createPill>[0]['pillPosition']) {
  fake.displays = [laptop(0, 0)]

  const directory = await mkdtemp(join(tmpdir(), 'openyap-display-'))

  disposals.push(() => rm(directory, { recursive: true, force: true }))

  const settings = await createSettingsStore(directory)

  await settings.update({ pillPosition })

  const { db } = openDatabase(directory)

  disposals.push(() => {
    if (db.isOpen) db.close()
  })

  const pill = createPill(settings.get())

  disposals.push(() => {
    pill.emit('closed')
  })

  connectCapture({
    pill,
    recordings: join(directory, 'recordings'),
    settings,
    platform: {
      notches: async () => [],
      paste: async () => ({}) as never,
      settle: async () => {},
      mediaPlaying: async () => false,
      media: async () => {},
      setHotkeys() {},
      onHotkey: () => () => {},
      accessibility: () => 'granted',
      requestAccessibility() {},
      dispose() {},
    },
    history: createHistory(db),
    usage: createUsage(db),
    dictation: createDictation({} as unknown as Parameters<typeof createDictation>[0]),
    deliver: (async () => ({})) as never,
    openSpeech() {},
  })

  return pill
}

// Docking moves the laptop to the left of a new main display, and macOS carries the pill with it.
function dock(pill: Awaited<ReturnType<typeof launch>>): void {
  const before = pill.getBounds()

  fake.displays = [external, laptop(-1440, 180)]
  pill.setBounds({ ...before, x: before.x - 1440, y: before.y + 180 })
  fake.screen.emit('display-added', {}, external)
}

test('a docked pill moves to its place on the new main display', async () => {
  const pill = await launch('center')

  dock(pill)

  const { width, height } = pill.getBounds()

  expect(pill.getBounds()).toEqual({
    ...pillPosition(
      'center',
      fake.displays.map((display) => display.workArea),
      external.workArea,
    ),
    width,
    height,
  })
})

test('a dragged pill stays where it is while it is on screen', async () => {
  const pill = await launch({ x: 100, y: 200 })

  dock(pill)

  expect(pill.getBounds()).toMatchObject({ x: 100, y: 200 })
})

test('a dragged pill comes back on screen when its display goes away', async () => {
  const pill = await launch({ x: 1300, y: 800 })

  fake.displays = [{ ...laptop(0, 0), workArea: { x: 0, y: 25, width: 1024, height: 743 } }]
  fake.screen.emit('display-metrics-changed', {}, fake.displays[0], ['bounds'])

  const { x, y, width, height } = pill.getBounds()

  expect(x + width).toBeLessThanOrEqual(1024)
  expect(y + height).toBeLessThanOrEqual(768)
})

test('a pill whose page crashed during a drag follows a display change again', async () => {
  const pill = await launch('center')
  const { webContents } = pill

  fake.ipc.get('openyap:dragStart')?.({ sender: webContents, senderFrame: webContents.mainFrame })
  webContents.emit('render-process-gone')
  dock(pill)

  const { width, height } = pill.getBounds()

  expect(pill.getBounds()).toEqual({
    ...pillPosition(
      'center',
      fake.displays.map((display) => display.workArea),
      external.workArea,
    ),
    width,
    height,
  })
})

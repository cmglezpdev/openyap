import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { keyRef } from '@shared/secrets/schema'
import { proxyUsageRow } from '@shared/usage.fixture'
import { createCaptureController, noticeLifetimeMs, summaryLifetimeMs } from './controller'
import type { PillSnapshot } from './controller'
import { createDictation } from '@main/dictation/dictation'
import { openDatabase } from '@main/storage/database'
import { createHistory, recordHistory } from '@main/storage/history'
import { createSettingsStore } from '@main/storage/settings'

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  vi.useRealTimers()
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

async function harness(
  options: {
    configured?: boolean
    transcriptionError?: string
    cleanupError?: string
    deliveryError?: string
    deliver?: Parameters<typeof createDictation>[0]['deliver']
    forSession?: Parameters<typeof createCaptureController>[0]['forSession']
    pasteLast?: () => Promise<void>
  } = {},
) {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-notices-'))
  const settings = await createSettingsStore(directory)

  const config = {
    provider: 'gateway',
    baseUrl: null,
    keyRef: keyRef.parse(crypto.randomUUID()),
    model: 'model',
  } as const

  if (options.configured !== false)
    await settings.update({ models: { transcription: config, cleanup: config } })

  const dictation = createDictation({
    transcribe: async () => {
      if (options.transcriptionError) throw new Error(options.transcriptionError)

      return 'Raw transcript.'
    },
    clean: async () => {
      if (options.cleanupError) throw new Error(options.cleanupError)

      return 'Cleaned transcript.'
    },
    deliver:
      options.deliver ??
      (async () => {
        if (options.deliveryError) throw new Error(options.deliveryError)

        return { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null }
      }),
  })

  const snapshots: PillSnapshot[] = []
  const sendCommand = vi.fn()

  const saveAudio = vi.fn(async () => {
    const path = join(directory, 'audio.webm')

    await writeFile(path, 'audio')

    return path
  })

  const controller = createCaptureController({
    dictation,
    settings,
    forSession: options.forSession ?? (() => []),
    saveAudio,
    pasteLast: options.pasteLast ?? (async () => {}),
    sendCommand,
    publish: (snapshot) => {
      snapshots.push(structuredClone(snapshot))
    },
  })

  controller.loaded()

  cleanups.push(async () => {
    controller.dispose()
    await rm(directory, { recursive: true, force: true })
  })

  return {
    controller,
    dictation,
    settings,
    config,
    snapshots,
    sendCommand,
    saveAudio,
    path: join(directory, 'audio.webm'),
    async record() {
      controller.toggle()

      const session = dictation.getState().sessions.at(-1)

      if (!session) throw new Error('Missing recording')

      controller.toggle()

      const finished = new Promise<void>((resolve) => {
        const off = dictation.subscribe((state) => {
          const current = state.sessions.find((item) => item.id === session.id)

          if (current?.state !== 'delivered' && current?.state !== 'failed') return

          off()
          resolve()
        })
      })

      await controller.captureFinished({
        id: session.id,
        audio: new Uint8Array([1]),
        mimeType: 'audio/webm;codecs=opus',
      })

      await finished
    },
  }
}

test('an unconfigured transcription rejects toggle, starts no session, and shows the setup notice', async () => {
  const h = await harness({ configured: false })

  vi.useFakeTimers()
  expect(h.controller.toggle()).toBe(false)
  expect(h.dictation.getState().sessions).toEqual([])
  expect(h.sendCommand).not.toHaveBeenCalled()

  expect(h.snapshots.at(-1)).toMatchObject({
    configured: false,
    notice: { kind: 'setup', message: 'Choose a speech to text model first.' },
  })

  vi.advanceTimersByTime(noticeLifetimeMs)
  expect(h.snapshots.at(-1)?.notice).toBeNull()
  h.controller.hover(true)
  expect(h.snapshots.at(-1)?.notice?.kind).toBe('setup')
  vi.advanceTimersByTime(noticeLifetimeMs * 2)
  expect(h.snapshots.at(-1)?.notice?.kind).toBe('setup')
  h.controller.hover(false)
  expect(h.snapshots.at(-1)?.notice).toBeNull()
  await h.settings.update({ models: { transcription: h.config, cleanup: null } })
  expect(h.snapshots.at(-1)?.configured).toBe(true)
  expect(h.controller.toggle()).toBe(true)
  expect(h.dictation.getState().sessions[0]?.state).toBe('recording')
})

test('a failed cleanup delivers the raw transcript, reports the cleanup error, and keeps the audio', async () => {
  const h = await harness({ cleanupError: 'Provider offline' })

  await h.record()

  expect(h.dictation.getState().sessions[0]).toMatchObject({
    state: 'delivered',
    finalText: 'Raw transcript.',
    cleanupError: 'Provider offline',
  })

  expect(h.snapshots.at(-1)?.notice).toEqual({
    kind: 'error',
    message: 'Cleanup failed: Provider offline. The raw transcript was pasted.',
  })

  expect(await readFile(h.path, 'utf8')).toBe('audio')
})

test('a failed transcription shows an error notice and keeps the audio', async () => {
  const h = await harness({ transcriptionError: 'Invalid transcription key' })

  await h.record()

  expect(h.snapshots.at(-1)?.notice).toEqual({
    kind: 'error',
    message: 'Invalid transcription key',
  })

  expect(await readFile(h.path, 'utf8')).toBe('audio')
})

test('a failed delivery shows an error notice and keeps the audio', async () => {
  const h = await harness({ deliveryError: 'Clipboard unavailable' })

  await h.record()
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Clipboard unavailable' })
  expect(await readFile(h.path, 'utf8')).toBe('audio')
})

test('a delivered session with no error keeps its audio', async () => {
  const h = await harness()

  await h.record()
  expect(await readFile(h.path, 'utf8')).toBe('audio')
  h.controller.loaded()
  expect(await readFile(h.path, 'utf8')).toBe('audio')
  expect(h.snapshots.at(-1)?.notice).toBeNull()
})

function failCapture(h: Awaited<ReturnType<typeof harness>>, error: string): void {
  h.controller.toggle()

  const session = h.dictation.getState().sessions.at(-1)

  if (!session) throw new Error('Missing recording')

  h.controller.captureFailed({ id: session.id, error })
}

test('notices wait in arrival order and each gets a full lifetime as the head', async () => {
  const h = await harness()

  vi.useFakeTimers()
  failCapture(h, 'First error')
  vi.advanceTimersByTime(noticeLifetimeMs - 1)
  failCapture(h, 'Second error')
  failCapture(h, 'Third error')
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'First error' })
  vi.advanceTimersByTime(1)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Second error' })
  vi.advanceTimersByTime(noticeLifetimeMs - 1)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Second error' })
  vi.advanceTimersByTime(1)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Third error' })
  vi.advanceTimersByTime(noticeLifetimeMs - 1)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Third error' })
  vi.advanceTimersByTime(1)
  expect(h.snapshots.at(-1)?.notice).toBeNull()
})

test('duplicates of the head or a waiting notice are skipped without restarting the timer', async () => {
  const h = await harness()

  vi.useFakeTimers()
  failCapture(h, 'First error')
  vi.advanceTimersByTime(noticeLifetimeMs - 1)
  failCapture(h, 'First error')
  failCapture(h, 'Second error')
  failCapture(h, 'Second error')
  vi.advanceTimersByTime(1)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Second error' })
  vi.advanceTimersByTime(noticeLifetimeMs)
  expect(h.snapshots.at(-1)?.notice).toBeNull()

  failCapture(h, 'First error')
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'First error' })
})

test.each(['toggle', 'hold'] as const)(
  '%s hotkey keeps the current and waiting errors, with their original lifetimes',
  async (source) => {
    const h = await harness()

    vi.useFakeTimers()
    failCapture(h, 'First error')
    failCapture(h, 'Second error')
    vi.advanceTimersByTime(noticeLifetimeMs - 1)
    h.controller.hotkey(key(source, 'down', 0))
    expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'First error' })
    vi.advanceTimersByTime(1)
    expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Second error' })
    vi.advanceTimersByTime(noticeLifetimeMs)
    expect(h.snapshots.at(-1)?.notice).toBeNull()
  },
)

test('hover pauses the head and leaving gives it a fresh lifetime before the next notice', async () => {
  const h = await harness()

  vi.useFakeTimers()
  failCapture(h, 'First error')
  vi.advanceTimersByTime(noticeLifetimeMs - 1)
  h.controller.hover(true)
  failCapture(h, 'Second error')
  vi.advanceTimersByTime(noticeLifetimeMs * 2)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'First error' })
  h.controller.hover(false)
  vi.advanceTimersByTime(noticeLifetimeMs - 1)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'First error' })
  vi.advanceTimersByTime(1)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Second error' })
  vi.advanceTimersByTime(noticeLifetimeMs)
  expect(h.snapshots.at(-1)?.notice).toBeNull()
})

test('an error arriving under a resting pointer dismisses on time, and only a fresh hover holds it', async () => {
  const h = await harness()

  vi.useFakeTimers()
  h.controller.hover(true)
  failCapture(h, 'Microphone blocked')
  vi.advanceTimersByTime(noticeLifetimeMs - 1)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Microphone blocked' })
  vi.advanceTimersByTime(1)
  expect(h.snapshots.at(-1)?.notice).toBeNull()

  // The pointer never left. Its next move holds the notice.
  failCapture(h, 'Network down')
  h.controller.hover(true)
  vi.advanceTimersByTime(noticeLifetimeMs * 2)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Network down' })
  h.controller.hover(false)
  vi.advanceTimersByTime(noticeLifetimeMs)
  expect(h.snapshots.at(-1)?.notice).toBeNull()
})

test('saving transcription removes a setup notice waiting behind an error without restarting the error', async () => {
  const h = await harness()

  vi.useFakeTimers()
  failCapture(h, 'Microphone blocked')
  await h.settings.update({ models: { transcription: null, cleanup: null } })
  expect(h.controller.toggle()).toBe(false)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Microphone blocked' })
  vi.advanceTimersByTime(noticeLifetimeMs - 1)
  await h.settings.update({ models: { transcription: h.config, cleanup: null } })
  expect(h.snapshots.at(-1)?.configured).toBe(true)
  expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Microphone blocked' })
  vi.advanceTimersByTime(1)
  expect(h.snapshots.at(-1)?.notice).toBeNull()
})

test.each(['leave', 'save'])(
  'removing hover setup by %s promotes a waiting error',
  async (action) => {
    const h = await harness()

    vi.useFakeTimers()
    h.controller.toggle()

    const session = h.dictation.getState().sessions.at(-1)

    if (!session) throw new Error('Missing recording')

    await h.settings.update({ models: { transcription: null, cleanup: null } })
    h.controller.hover(true)
    h.controller.captureFailed({ id: session.id, error: 'Microphone blocked' })
    expect(h.snapshots.at(-1)?.notice?.kind).toBe('setup')

    if (action === 'save') {
      await h.settings.update({ models: { transcription: h.config, cleanup: null } })
      expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Microphone blocked' })
      vi.advanceTimersByTime(noticeLifetimeMs * 2)
      expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Microphone blocked' })
    }

    h.controller.hover(false)
    expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Microphone blocked' })
    vi.advanceTimersByTime(noticeLifetimeMs - 1)
    expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message: 'Microphone blocked' })
    vi.advanceTimersByTime(1)
    expect(h.snapshots.at(-1)?.notice).toBeNull()
  },
)

const key = (
  action: 'toggle' | 'hold' | 'cancel',
  phase: 'down' | 'up' | 'cancel',
  at: number,
) => ({
  action,
  phase,
  at,
})

const states = (h: Awaited<ReturnType<typeof harness>>) =>
  h.dictation.getState().sessions.map((session) => session.state)

test('Option+D down toggles a recording on and off', async () => {
  const h = await harness()

  h.controller.hotkey(key('toggle', 'down', 0))
  expect(states(h)).toEqual(['recording'])

  expect(h.sendCommand).toHaveBeenCalledWith({
    type: 'start',
    id: h.dictation.getState().sessions[0]?.id,
    cue: 'now',
  })

  h.controller.hotkey(key('toggle', 'up', 300))
  expect(states(h)).toEqual(['recording'])
  h.controller.hotkey(key('toggle', 'down', 900))

  expect(h.sendCommand).toHaveBeenLastCalledWith({
    type: 'stop',
    id: h.dictation.getState().sessions[0]?.id,
  })
})

test('with no transcription model either shortcut records nothing and shows the setup notice', async () => {
  const h = await harness({ configured: false })

  for (const event of [key('toggle', 'down', 0), key('hold', 'down', 10)]) {
    h.controller.hotkey(event)
    expect(h.dictation.getState().sessions).toEqual([])
    expect(h.sendCommand).not.toHaveBeenCalled()

    expect(h.snapshots.at(-1)?.notice).toEqual({
      kind: 'setup',
      message: 'Choose a speech to text model first.',
    })
  }

  h.controller.hotkey(key('hold', 'up', 2000))
  expect(h.dictation.getState().sessions).toEqual([])
})

test('the hold shortcut records while it is held and delivers on release', async () => {
  const h = await harness()

  h.controller.hotkey(key('hold', 'down', 1000))

  const session = h.dictation.getState().sessions[0]

  if (!session) throw new Error('Missing recording')

  expect(session.state).toBe('recording')
  h.controller.hotkey(key('hold', 'up', 1500))
  expect(h.sendCommand).toHaveBeenLastCalledWith({ type: 'stop', id: session.id })

  await h.controller.captureFinished({
    id: session.id,
    audio: new Uint8Array([1]),
    mimeType: 'audio/webm;codecs=opus',
  })

  await vi.waitFor(() => {
    expect(states(h)).toEqual(['delivered'])
  })
})

test('a hold shorter than 200 ms cancels the session', async () => {
  const h = await harness()

  h.controller.hotkey(key('hold', 'down', 1000))

  const id = h.dictation.getState().sessions[0]?.id

  h.controller.hotkey(key('hold', 'up', 1199))
  expect(h.sendCommand).toHaveBeenLastCalledWith({ type: 'cancel', id, keep: false })
  expect(states(h)).toEqual(['cancelled'])
  expect(h.saveAudio).not.toHaveBeenCalled()
  h.controller.hotkey(key('hold', 'down', 3000))
  h.controller.hotkey(key('hold', 'up', 3200))
  expect(states(h)).toEqual(['cancelled', 'recording'])
})

test('a hold cancel event cancels the session and its release changes nothing', async () => {
  const h = await harness()

  h.controller.hotkey(key('hold', 'down', 1000))
  h.controller.hotkey(key('hold', 'cancel', 1900))
  expect(states(h)).toEqual(['cancelled'])
  h.controller.hotkey(key('hold', 'up', 2500))
  expect(states(h)).toEqual(['cancelled'])
})

test('a hold pressed during a toggle recording is ignored, and so is its release', async () => {
  const h = await harness()

  h.controller.hotkey(key('toggle', 'down', 0))

  const id = h.dictation.getState().sessions[0]?.id

  h.controller.hotkey(key('hold', 'down', 500))
  h.controller.hotkey(key('hold', 'up', 1500))
  expect(states(h)).toEqual(['recording'])
  expect(h.sendCommand.mock.calls).toEqual([[{ type: 'start', id, cue: 'now' }]])
})

test('a toggle that ends a hold recording leaves the release with nothing to stop', async () => {
  const h = await harness()

  h.controller.hotkey(key('hold', 'down', 0))

  const id = h.dictation.getState().sessions[0]?.id

  h.controller.hotkey(key('toggle', 'down', 500))
  h.controller.hotkey(key('hold', 'up', 1500))

  expect(h.sendCommand.mock.calls).toEqual([
    [{ type: 'start', id, cue: 'after-hold' }],
    [{ type: 'stop', id }],
  ])

  expect(states(h)).toEqual(['recording'])
})

test.each([false, true])(
  'hide idle setting %s keeps every active stage visible until delivery',
  async (hideIdlePill) => {
    const h = await harness()

    await h.settings.update({ hideIdlePill })
    h.controller.loaded()
    expect(h.snapshots.at(-1)?.hidden).toBe(hideIdlePill)
    await h.record()

    for (const state of ['recording', 'transcribing', 'cleaning', 'ready', 'delivering']) {
      const active = h.snapshots.filter((snapshot) =>
        snapshot.sessions.some((session) => session.state === state),
      )

      expect(active.length, state).toBeGreaterThan(0)

      expect(
        active.every((snapshot) => !snapshot.hidden),
        state,
      ).toBe(true)
    }

    expect(h.snapshots.at(-1)).toMatchObject({ hidden: hideIdlePill, notice: null })
    expect(h.dictation.getState().sessions[0]?.state).toBe('delivered')
    if (!hideIdlePill) expect(h.snapshots.every((snapshot) => !snapshot.hidden)).toBe(true)
  },
)

test('hide idle keeps setup notices visible for their lifetime', async () => {
  const h = await harness({ configured: false })

  await h.settings.update({ hideIdlePill: true })
  vi.useFakeTimers()
  expect(h.snapshots.at(-1)?.hidden).toBe(true)
  h.controller.toggle()
  expect(h.snapshots.at(-1)).toMatchObject({ hidden: false, notice: { kind: 'setup' } })
  vi.advanceTimersByTime(noticeLifetimeMs - 1)
  expect(h.snapshots.at(-1)?.hidden).toBe(false)
  vi.advanceTimersByTime(1)
  expect(h.snapshots.at(-1)).toMatchObject({ hidden: true, notice: null })
})

test.each(['toggle', 'hold'] as const)(
  'Cancel discards a recording started by %s and ignores its release',
  async (source) => {
    const h = await harness()

    h.controller.hotkey(key(source, 'down', 0))

    const id = h.dictation.getState().sessions[0]?.id

    h.controller.hotkey(key('cancel', 'up', 100))
    h.controller.hotkey(key('cancel', 'cancel', 150))
    expect(states(h)).toEqual(['recording'])
    h.controller.hotkey(key('cancel', 'down', 500))
    expect(states(h)).toEqual(['cancelled'])
    expect(h.sendCommand).toHaveBeenLastCalledWith({ type: 'cancel', id, keep: false })
    expect(h.saveAudio).not.toHaveBeenCalled()
    h.controller.toggle()
    h.controller.hotkey(key('hold', 'up', 1000))
    h.controller.hotkey(key('cancel', 'up', 1100))
    expect(states(h)).toEqual(['cancelled', 'recording'])

    expect(h.sendCommand.mock.calls.map(([command]) => command.type)).toEqual([
      'start',
      'cancel',
      'start',
    ])
  },
)

test.each([
  {
    route: 'the cancel shortcut',
    source: 'toggle',
    cancel: (h: Awaited<ReturnType<typeof harness>>) =>
      h.controller.hotkey(key('cancel', 'down', 2000)),
  },
  {
    route: 'the pill',
    source: 'toggle',
    cancel: (h: Awaited<ReturnType<typeof harness>>) => h.controller.cancel(),
  },
  {
    route: 'a hold cancel event',
    source: 'hold',
    cancel: (h: Awaited<ReturnType<typeof harness>>) =>
      h.controller.hotkey(key('hold', 'cancel', 2000)),
  },
] as const)(
  'a dictation cancelled by $route reaches History only with the setting on',
  async ({ source, cancel }) => {
    const h = await harness()
    const { db } = openDatabase(dirname(h.path))
    const history = createHistory(db)
    const offHistory = recordHistory(h.dictation, history)

    cleanups.unshift(async () => {
      offHistory()
      db.close()
    })

    for (const keep of [false, true]) {
      h.controller.hotkey(key(source, 'down', 0))
      // The setting counts when the user cancels, not when the recording starts.
      await h.settings.update({ keepCancelled: keep })

      const id = h.dictation.getState().sessions.at(-1)?.id

      if (!id) throw new Error('Missing recording')

      cancel(h)
      expect(h.sendCommand).toHaveBeenLastCalledWith({ type: 'cancel', id, keep })

      await h.controller.captureFinished({
        id,
        audio: new Uint8Array([1]),
        mimeType: 'audio/webm;codecs=opus',
      })

      expect(h.saveAudio).toHaveBeenCalledTimes(keep ? 1 : 0)

      expect(history.list(10).rows).toEqual(
        keep
          ? [
              expect.objectContaining({
                id,
                state: 'cancelled',
                audioPath: h.path,
                rawText: null,
                finalText: null,
              }),
            ]
          : [],
      )
    }

    expect(states(h)).toEqual(['cancelled', 'cancelled'])
    expect(h.snapshots.at(-1)?.notice).toBeNull()
  },
)

test('Cancel while idle does nothing', async () => {
  const h = await harness()

  h.controller.hotkey(key('cancel', 'down', 0))
  expect(states(h)).toEqual([])
  expect(h.sendCommand).not.toHaveBeenCalled()
})

test('Paste last routes down only without creating a recording or changing sessions', async () => {
  const pasteLast = vi.fn(async () => {})
  const h = await harness({ pasteLast, configured: false })

  for (const phase of ['up', 'cancel'] as const)
    h.controller.hotkey({ action: 'pasteLast', phase, at: 0 })
  expect(pasteLast).not.toHaveBeenCalled()
  h.controller.hotkey({ action: 'pasteLast', phase: 'down', at: 0 })
  await vi.waitFor(() => expect(pasteLast).toHaveBeenCalledOnce())
  expect(h.dictation.getState().sessions).toEqual([])
  expect(h.sendCommand).not.toHaveBeenCalled()
})

test('Paste last failures use the existing pill notice', async () => {
  const message = 'No dictation to paste yet.'

  const h = await harness({
    pasteLast: async () => {
      throw new Error(message)
    },
  })

  h.controller.hotkey({ action: 'pasteLast', phase: 'down', at: 0 })
  await vi.waitFor(() => expect(h.snapshots.at(-1)?.notice).toEqual({ kind: 'error', message }))
  expect(h.dictation.getState().sessions).toEqual([])
})

test('Paste last ignores presses during dictation delivery and during an unfinished replay', async () => {
  let finish: () => void = () => {}

  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })

  const pasteLast = vi.fn(() => pending)

  const h = await harness({
    pasteLast,
    deliver: async () => {
      await pending

      return { bundleId: 'test.app', appName: 'Test', windowTitle: null, project: null }
    },
  })

  h.dictation.start()
  h.dictation.stop('audio.webm')
  await vi.waitFor(() => expect(states(h)).toEqual(['delivering']))
  h.controller.hotkey({ action: 'pasteLast', phase: 'down', at: 0 })
  expect(pasteLast).not.toHaveBeenCalled()
  finish()
  await vi.waitFor(() => expect(states(h)).toEqual(['delivered']))

  let finishReplay: () => void = () => {}

  pasteLast.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finishReplay = resolve
      }),
  )

  h.controller.hotkey({ action: 'pasteLast', phase: 'down', at: 1 })
  h.controller.hotkey({ action: 'pasteLast', phase: 'down', at: 2 })
  expect(pasteLast).toHaveBeenCalledOnce()
  finishReplay()
})

test('quitting waits for a replay in flight and refuses new ones', async () => {
  let finishReplay: () => void = () => {}

  const pasteLast = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finishReplay = resolve
      }),
  )

  const h = await harness({ pasteLast })

  h.controller.hotkey({ action: 'pasteLast', phase: 'down', at: 0 })

  let closed = false

  const closing = h.controller.closePasteLast().then(() => {
    closed = true
  })

  await Promise.resolve()
  expect(closed).toBe(false)
  finishReplay()
  await closing
  expect(closed).toBe(true)

  h.controller.hotkey({ action: 'pasteLast', phase: 'down', at: 1 })
  expect(pasteLast).toHaveBeenCalledOnce()
})

test.each([false, true])(
  'notch idle stays hidden with hideIdlePill %s and active sessions stay visible',
  async (hideIdlePill) => {
    const h = await harness()

    await h.settings.update({ pillPosition: 'notch', hideIdlePill })
    h.controller.loaded()
    expect(h.snapshots.at(-1)?.hidden).toBe(true)
    await h.record()

    for (const state of ['recording', 'transcribing', 'cleaning', 'ready', 'delivering']) {
      expect(
        h.snapshots
          .filter((snapshot) => snapshot.sessions.some((session) => session.state === state))
          .every((snapshot) => !snapshot.hidden),
      ).toBe(true)
    }

    expect(h.snapshots.at(-1)).toMatchObject({ hidden: false, notice: null })
    await h.settings.update({ pillPosition: 'center' })
    expect(h.snapshots.at(-1)?.hidden).toBe(hideIdlePill)
  },
)

test.each(['notch', 'center'] as const)(
  'delivery shows a summary only in %s placement when notch is selected',
  async (pillPosition) => {
    const h = await harness()

    await h.settings.update({ pillPosition })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await h.record()

    expect(h.snapshots.at(-1)?.summary).toEqual(
      pillPosition === 'notch' ? { words: null, costUsd: null } : null,
    )

    expect(h.snapshots.at(-1)?.hidden).toBe(false)
    vi.advanceTimersByTime(summaryLifetimeMs - 1)
    expect(h.snapshots.at(-1)?.hidden).toBe(false)
    vi.advanceTimersByTime(1)
    expect(h.snapshots.at(-1)?.summary).toBeNull()
    expect(h.snapshots.at(-1)?.hidden).toBe(pillPosition === 'notch')
  },
)

test('notch summary reads the delivered session usage and clears immediately on a new recording', async () => {
  const forSession = vi.fn<Parameters<typeof createCaptureController>[0]['forSession']>(
    (sessionId) => [{ ...proxyUsageRow, id: 1, sessionId }],
  )

  const h = await harness({ forSession })

  await h.settings.update({ pillPosition: 'notch' })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  await h.record()
  expect(forSession).toHaveBeenCalledWith(h.dictation.getState().sessions[0]?.id)
  expect(h.snapshots.at(-1)?.summary).toEqual({ words: 5, costUsd: 0.0006 })
  h.controller.toggle()
  expect(h.snapshots.at(-1)).toMatchObject({ summary: null, hidden: false })
  vi.advanceTimersByTime(summaryLifetimeMs)
  expect(h.snapshots.at(-1)).toMatchObject({ summary: null, hidden: false })
})

test('a rejected cleanup counts the pasted raw transcript but still charges the cleanup call', async () => {
  const h = await harness({
    cleanupError: 'Cleanup returned no text',
    forSession: (sessionId) => [
      { ...proxyUsageRow, id: 1, sessionId },
      { ...proxyUsageRow, id: 2, sessionId, kind: 'cleanup', words: 0, costUsd: 0.0004 },
    ],
  })

  await h.settings.update({ pillPosition: 'notch' })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  await h.record()
  expect(h.snapshots.at(-1)?.summary).toEqual({ words: 5, costUsd: 0.001 })
})

test('leaving notch clears the summary and returning does not restore it', async () => {
  const h = await harness()

  await h.settings.update({ pillPosition: 'notch' })
  await h.record()
  await h.settings.update({ pillPosition: 'center' })
  expect(h.snapshots.at(-1)?.summary).toBeNull()
  await h.settings.update({ pillPosition: 'notch' })
  expect(h.snapshots.at(-1)).toMatchObject({ summary: null, hidden: true })
})

test('notices remain visible below a summary and outlive it', async () => {
  const h = await harness({ cleanupError: 'Offline' })

  await h.settings.update({ pillPosition: 'notch' })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  await h.record()
  expect(h.snapshots.at(-1)).toMatchObject({ hidden: false, notice: { kind: 'error' } })
  expect(h.snapshots.at(-1)?.summary).not.toBeNull()
  vi.advanceTimersByTime(summaryLifetimeMs)

  expect(h.snapshots.at(-1)).toMatchObject({
    summary: null,
    hidden: false,
    notice: { kind: 'error' },
  })

  vi.advanceTimersByTime(noticeLifetimeMs - summaryLifetimeMs)
  expect(h.snapshots.at(-1)).toMatchObject({ summary: null, hidden: true, notice: null })
})

test('closing the controller cancels the summary timeout', async () => {
  const h = await harness()

  await h.settings.update({ pillPosition: 'notch' })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  await h.record()
  h.controller.dispose()

  const count = h.snapshots.length

  vi.advanceTimersByTime(summaryLifetimeMs)
  expect(h.snapshots).toHaveLength(count)
})

test('page hotkeys leave capture, an active hold and replay untouched', async () => {
  const pasteLast = vi.fn(async () => {})
  const h = await harness({ pasteLast })

  const pages = ['openHistory', 'openAnalytics', 'openDictionary', 'openSettings'] as const

  for (const action of pages)
    for (const phase of ['down', 'up', 'cancel'] as const)
      h.controller.hotkey({ action, phase, at: 1 })

  expect(h.dictation.getState().sessions).toEqual([])
  expect(h.sendCommand).not.toHaveBeenCalled()

  h.controller.hotkey({ action: 'hold', phase: 'down', at: 10 })

  const recording = h.dictation.getState().sessions

  expect(recording).toHaveLength(1)
  expect(recording[0]?.state).toBe('recording')
  for (const action of pages)
    for (const phase of ['down', 'up', 'cancel'] as const)
      h.controller.hotkey({ action, phase, at: 1000 })

  expect(h.dictation.getState().sessions).toEqual(recording)
  expect(h.sendCommand).toHaveBeenCalledTimes(1)
  expect(pasteLast).not.toHaveBeenCalled()
})

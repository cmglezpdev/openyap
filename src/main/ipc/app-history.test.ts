import { rmSync } from 'node:fs'
import { mkdtemp, rm, writeFile, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import type { RequestInput } from '@shared/app-ipc'
import { sessionId } from '@shared/session'
import { createAppHandlers, handleAppRequest } from './app-handlers'
import { createHistoryManagement } from '@main/history/management'
import { recordingPath } from '@main/history/audio-files'
import { startAudioRetention } from '@main/history/audio-retention'
import { createHistoryActions } from '@main/history/actions'
import { createDictation } from '@main/dictation/dictation'
import { createPipeline } from '@main/models/pipeline'
import { createSavedModels } from '@main/models/saved-models'
import { providers } from '@main/providers'
import { createSecretStore } from '@main/secrets/store'
import { testCipher } from '@main/secrets/test-cipher'
import { openDatabase } from '@main/storage/database'
import { createHistory, recordHistory } from '@main/storage/history'
import { createUsage } from '@main/storage/usage'
import { createSettingsStore } from '@main/storage/settings'
import { createTelemetry } from '@main/telemetry/telemetry'

const disposals: (() => void | Promise<void>)[] = []

afterEach(async () => {
  for (const dispose of disposals.splice(0).reverse()) await dispose()
  vi.useRealTimers()
})

async function harness(
  options: Pick<Parameters<typeof createHistoryManagement>[0], 'schedule' | 'removeAudio'> = {},
) {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-app-history-'))

  disposals.push(() => rm(directory, { recursive: true, force: true }))

  const { db: database, warning: historyWarning } = openDatabase(directory)

  disposals.push(() => database.close())

  const history = createHistory(database)
  const settings = await createSettingsStore(directory)
  const secrets = createSecretStore({ directory, cipher: testCipher() })
  const pipeline = { transcribe: vi.fn(async () => 'raw'), clean: vi.fn(async () => 'Final.') }

  const target = {
    bundleId: 'test.app',
    appName: 'Test',
    windowTitle: 'Project',
    project: 'Project',
  }

  const dictation = createDictation({ ...pipeline, deliver: async () => target })

  disposals.push(recordHistory(dictation, history))

  const actions = createHistoryActions({
    history,
    settings,
    pipeline,
    recordingPath: (id) => `${id}.webm`,
  })

  const usage = createUsage(database)
  const showItemInFolder = vi.fn()

  const historyManagement = createHistoryManagement({
    history,
    usage,
    actions,
    recordingPath: (id) => recordingPath(directory, id),
    showItemInFolder,
    ...options,
  })

  disposals.push(historyManagement.flush)

  const copyText = vi.fn(async () => {})
  let openAtLogin = false

  const handlers = createAppHandlers({
    telemetry: createTelemetry({
      db: database,
      settings,
      version: '0.0.1',
      key: 'phc_test',
      enabled: false,
    }),
    loginItem: {
      get: () => openAtLogin,
      set(value) {
        openAtLogin = value
      },
      openedAtLogin: () => false,
    },
    version: '0.0.1',
    openExternal: async () => {},
    updater: {
      getState: () => ({ kind: 'idle', checkedAt: null }),
      checkForUpdate() {},
      installUpdate() {},
    },
    microphone: { get: () => 'granted', request: async () => true },
    toggleDictation() {},
    settings,
    secrets,
    providers,
    pipeline: createPipeline({
      settings,
      secrets,
      providers,
      readFile,
      recordUsage() {},
    }),
    savedModels: createSavedModels({ settings, secrets }),
    history,
    historyWarning,
    usage,
    historyManagement,
    actions,
    copyText,
    platform: { accessibility: () => 'granted', requestAccessibility() {} },
    hotkeys: { suspend() {} },
  })

  return {
    directory,
    settings,
    handlers,
    history,
    target,
    copyText,
    dictation,
    usage,
    historyManagement,
    actions,
    pipeline,
    showItemInFolder,
    database,
  }
}

test('app settings save a trimmed prompt, exact deduplicated dictionary and project rules durably', async () => {
  const h = await harness()

  expect(
    await handleAppRequest(h.handlers, 'saveCleanupPrompt', {
      cleanupPrompt: '  Fix punctuation.  ',
    }),
  ).toMatchObject({ ok: true, value: { cleanupPrompt: 'Fix punctuation.' } })

  expect(
    await handleAppRequest(h.handlers, 'saveDictionary', {
      dictionary: [{ id: 'general', name: 'General', words: ['  OpenYap ', 'OpenYap', 'openyap'] }],
    }),
  ).toMatchObject({
    ok: true,
    value: { dictionary: [{ id: 'general', name: 'General', words: ['OpenYap'] }] },
  })

  expect(
    await handleAppRequest(h.handlers, 'saveProjectRules', {
      projectRules: [{ bundleId: 'app', pattern: '* — {project}' }],
    }),
  ).toMatchObject({ ok: true })

  expect((await createSettingsStore(h.directory)).get()).toMatchObject({
    cleanupPrompt: 'Fix punctuation.',
    dictionary: [{ id: 'general', name: 'General', words: ['OpenYap'] }],
    projectRules: [{ bundleId: 'app', pattern: '* — {project}' }],
  })

  for (const input of ['', ' '.repeat(10), 'x'.repeat(20001)])
    expect(
      await handleAppRequest(h.handlers, 'saveCleanupPrompt', { cleanupPrompt: input }),
    ).toMatchObject({ ok: false })

  expect(
    await handleAppRequest(h.handlers, 'saveProjectRules', {
      projectRules: [{ bundleId: 'app', pattern: '*' }],
    }),
  ).toMatchObject({ ok: false })

  expect(h.settings.get().cleanupPrompt).toBe('Fix punctuation.')
})

test('history IPC exposes text, target and actions without audio paths, and copies final text in main', async () => {
  const h = await harness()
  const id = sessionId.parse(crypto.randomUUID())

  h.history.record({
    id,
    seq: 1,
    startedAt: 123,
    stoppedAt: 1123,
    state: 'delivered',
    audioPath: '/private/recording.webm',
    rawText: 'raw',
    finalText: 'Final.',
    cleanupError: 'offline',
    target: h.target,
  })

  const reply = await handleAppRequest(h.handlers, 'listHistory', {
    limit: 5,
    search: '',
    apps: [],
    projects: [],
  })

  expect(reply).toEqual({
    ok: true,
    value: {
      more: false,
      total: 1,
      warning: null,
      entries: [
        {
          id,
          startedAt: 123,
          state: 'delivered',
          text: 'Final.',
          rawText: 'raw',
          words: 1,
          costUsd: null,
          audioSeconds: null,
          hasAudio: false,
          error: null,
          cleanupError: 'offline',
          target: h.target,
          actions: ['clean'],
          busy: false,
        },
      ],
    },
  })

  expect(JSON.stringify(reply)).not.toContain('recording.webm')

  expect(await handleAppRequest(h.handlers, 'copyHistoryText', { id })).toEqual({
    ok: true,
    value: undefined,
  })

  expect(h.copyText).toHaveBeenCalledExactlyOnceWith('Final.')

  expect(await handleAppRequest(h.handlers, 'listHistory', { limit: 0 })).toMatchObject({
    ok: false,
  })

  expect(
    await handleAppRequest(h.handlers, 'runHistoryAction', { id, action: 'paste' }),
  ).toMatchObject({ ok: false })

  expect(
    await handleAppRequest(h.handlers, 'runHistoryAction', { id, action: 'unknown' }),
  ).toMatchObject({ ok: false })
})

test('history IPC turns a failed row into text to copy and refuses copying missing text', async () => {
  const h = await harness()
  const id = sessionId.parse(crypto.randomUUID())

  h.history.record({
    id,
    seq: 1,
    startedAt: 123,
    stoppedAt: 1123,
    state: 'failed',
    step: 'transcribing',
    audioPath: '/private/kept.webm',
    error: 'offline',
  })

  expect(await handleAppRequest(h.handlers, 'copyHistoryText', { id })).toEqual({
    ok: false,
    error: 'This dictation has no text to copy',
  })

  expect(await handleAppRequest(h.handlers, 'runHistoryAction', { id, action: 'retry' })).toEqual({
    ok: true,
    value: undefined,
  })

  expect(
    await handleAppRequest(h.handlers, 'listHistory', {
      limit: 5,
      search: '',
      apps: [],
      projects: [],
    }),
  ).toMatchObject({
    ok: true,
    value: {
      entries: [{ id, state: 'recovered', text: 'raw', target: null, actions: [] }],
    },
  })

  expect(await handleAppRequest(h.handlers, 'copyHistoryText', { id })).toMatchObject({ ok: true })
  expect(h.copyText).toHaveBeenCalledExactlyOnceWith('raw')
})

const query: RequestInput<'listHistory'> = { limit: 50, search: '', apps: [], projects: [] }

function delivered(
  h: Awaited<ReturnType<typeof harness>>,
  overrides: Partial<Extract<Parameters<typeof h.history.record>[0], { state: 'delivered' }>> = {},
) {
  const row = {
    id: sessionId.parse(crypto.randomUUID()),
    seq: 1,
    startedAt: 1,
    stoppedAt: 1001,
    state: 'delivered',
    audioPath: '/untrusted/path.webm',
    rawText: 'private raw',
    finalText: 'Café mañana',
    cleanupError: null,
    target: h.target,
    ...overrides,
  } as const

  h.history.record(row)

  return row
}

function cancelled(h: Awaited<ReturnType<typeof harness>>, startedAt = 1) {
  const id = sessionId.parse(crypto.randomUUID())

  h.history.record({ id, seq: 1, startedAt, state: 'cancelled', audioPath: '/untrusted/path.webm' })

  return id
}

function usageFor(h: Awaited<ReturnType<typeof harness>>, id: ReturnType<typeof delivered>['id']) {
  h.usage.record({
    sessionId: id,
    kind: 'transcription',
    createdAt: '2026-10-01T12:00:00Z',
    provider: 'gateway',
    model: 'test',
    text: 'private raw',
    elapsedMs: 10,
    audioSeconds: 5,
    inputTokens: null,
    outputTokens: null,
    costUsd: 0.01,
    words: 2,
  })
}

test('history searches all shown text case- and accent-insensitively, with OR inside filters and AND across them', async () => {
  const h = await harness()
  const first = delivered(h)

  const second = delivered(h, {
    startedAt: 2,
    finalText: 'CAFE mañana',
    target: { ...h.target, bundleId: 'other.app', project: 'Other' },
  })

  delivered(h, { startedAt: 3, finalText: 'Something else' })

  const list = (input = query) => handleAppRequest(h.handlers, 'listHistory', input)

  expect(await list({ ...query, search: 'cafe', limit: 1 })).toMatchObject({
    ok: true,
    value: {
      total: 2,
      more: true,
      entries: [{ id: second.id }],
    },
  })

  expect(
    await list({
      ...query,
      search: 'CAFÉ',
      apps: ['test.app', 'other.app'],
      projects: ['Project', 'Other'],
    }),
  ).toMatchObject({
    ok: true,
    value: { total: 2, entries: [{ id: second.id }, { id: first.id }] },
  })

  expect(
    await list({ ...query, search: 'mañana', apps: ['test.app'], projects: ['Other'] }),
  ).toMatchObject({ ok: true, value: { total: 0, entries: [] } })

  expect(await list({ ...query, search: 'private raw' })).toMatchObject({
    ok: true,
    value: { total: 0 },
  })

  expect(await list({ ...query, search: "%' OR 1=1 --" })).toMatchObject({
    ok: true,
    value: { total: 0 },
  })

  expect(await handleAppRequest(h.handlers, 'listHistoryFilters', undefined)).toEqual({
    ok: true,
    value: {
      apps: [
        { bundleId: 'other.app', appName: 'Test', count: 1 },
        { bundleId: 'test.app', appName: 'Test', count: 2 },
      ],
      projects: [
        { project: 'Other', count: 1 },
        { project: 'Project', count: 2 },
      ],
    },
  })
})

test('history reports shown words, distinct raw text, summed known costs, latest transcription seconds and live file presence', async () => {
  const h = await harness()
  const first = delivered(h)
  const noUsage = delivered(h, { finalText: 'Same.', rawText: 'Same.' })

  usageFor(h, first.id)

  const record = h.usage.list()[0]

  if (!record) throw new Error('Missing usage')

  const { id: _id, target: _target, ...usage } = record

  h.usage.record({ ...usage, kind: 'cleanup', costUsd: 0.02, audioSeconds: null })
  h.usage.record({ ...usage, createdAt: '2026-10-02T12:00:00Z', costUsd: null, audioSeconds: 9 })
  await writeFile(recordingPath(h.directory, first.id), 'audio')

  expect(await handleAppRequest(h.handlers, 'listHistory', query)).toMatchObject({
    ok: true,
    value: {
      entries: [
        {
          id: noUsage.id,
          rawText: null,
          words: 1,
          costUsd: null,
          audioSeconds: null,
          hasAudio: false,
        },
        {
          id: first.id,
          rawText: 'private raw',
          words: 2,
          costUsd: 0.03,
          audioSeconds: 9,
          hasAudio: true,
        },
      ],
    },
  })

  h.usage.record({ ...usage, costUsd: 0, sessionId: noUsage.id })
  expect(h.history.get(noUsage.id)?.costUsd).toBe(0)
})

test('pending delete hides every history query at once, undo restores it, and expiry erases usage text but keeps measurements', async () => {
  const h = await harness()
  const row = delivered(h)

  usageFor(h, row.id)
  await writeFile(recordingPath(h.directory, row.id), 'audio')

  const usageChanged = vi.fn()

  const target = h.usage.list()[0]?.target

  expect(target).not.toBeNull()
  h.usage.subscribe(usageChanged)
  vi.useFakeTimers()

  expect(await handleAppRequest(h.handlers, 'deleteHistoryEntry', { id: row.id })).toMatchObject({
    ok: true,
  })

  expect(h.history.get(row.id)).toBeNull()

  expect(await handleAppRequest(h.handlers, 'listHistory', query)).toMatchObject({
    ok: true,
    value: { total: 0, entries: [] },
  })

  expect(h.history.filters()).toEqual({ apps: [], projects: [] })
  expect(h.history.apps()).toEqual([])
  expect(h.historyManagement.storage()).toEqual({ bytes: 0, files: 0 })
  expect(await readFile(recordingPath(h.directory, row.id), 'utf8')).toBe('audio')
  vi.advanceTimersByTime(4999)
  expect(h.usage.list()[0]?.text).toBe('private raw')

  expect(
    await handleAppRequest(h.handlers, 'undoDeleteHistoryEntry', { id: row.id }),
  ).toMatchObject({ ok: true })

  expect(h.history.get(row.id)?.finalText).toBe('Café mañana')
  expect(h.historyManagement.storage()).toEqual({ bytes: 5, files: 1 })
  vi.advanceTimersByTime(1)
  expect(h.history.get(row.id)).not.toBeNull()
  h.historyManagement.deleteEntry(row.id)
  vi.advanceTimersByTime(5000)
  expect(await readdir(h.directory)).not.toContain(`${row.id}.webm`)
  expect(h.history.get(row.id)).toBeNull()
  expect(h.usage.list()[0]).toMatchObject({ text: '', costUsd: 0.01, words: 2, audioSeconds: 5 })
  expect(h.usage.list()[0]?.target).toEqual(target)
  expect(usageChanged).toHaveBeenCalledExactlyOnceWith(row.id)
  expect(() => h.historyManagement.undoDeleteEntry(row.id)).toThrow('no longer')
})

test('flush commits injected timers in audio-first order and cancels them', async () => {
  const timers: { callback: () => void; cancel: ReturnType<typeof vi.fn> }[] = []

  const h = await harness({
    removeAudio(path) {
      expect(h.database.prepare('SELECT id FROM history').all()).toHaveLength(1)
      expect(h.usage.list()[0]?.text).toBe('private raw')
      rmSync(path, { force: true })
    },
    schedule(callback, delay) {
      expect(delay).toBe(5000)

      const cancel = vi.fn()

      timers.push({ callback, cancel })

      return cancel
    },
  })

  const row = delivered(h)

  usageFor(h, row.id)
  await writeFile(recordingPath(h.directory, row.id), 'audio')
  h.historyManagement.deleteEntry(row.id)
  h.historyManagement.flush()
  h.historyManagement.flush()
  expect(timers[0]?.cancel).toHaveBeenCalledOnce()
  expect(await readdir(h.directory)).not.toContain(`${row.id}.webm`)
  expect(h.database.prepare('SELECT id FROM history').all()).toEqual([])
  expect(h.usage.list()[0]?.text).toBe('')
})

test('clear and delete audio skip in-progress and busy rows, and storage ignores orphans and in-progress files', async () => {
  const h = await harness()
  const settled = delivered(h)
  const cancel = cancelled(h)
  const failed = sessionId.parse(crypto.randomUUID())
  const inProgress = sessionId.parse(crypto.randomUUID())
  const busy = delivered(h, { cleanupError: 'offline' })
  const pending = Promise.withResolvers<string>()

  h.pipeline.transcribe.mockImplementation(() => pending.promise)

  h.history.record({
    id: inProgress,
    seq: 2,
    startedAt: 2,
    stoppedAt: 1002,
    state: 'transcribing',
    audioPath: 'kept.webm',
  })

  h.history.record({
    id: failed,
    seq: 3,
    startedAt: 3,
    stoppedAt: 1003,
    state: 'failed',
    step: 'transcribing',
    audioPath: 'kept.webm',
    error: 'offline',
  })

  for (const id of [settled.id, cancel, failed, inProgress, busy.id])
    await writeFile(recordingPath(h.directory, id), 'audio')
  await writeFile(join(h.directory, 'orphan.webm'), 'orphan')
  usageFor(h, settled.id)

  const run = h.actions.run(busy.id, 'transcribe')

  expect(h.actions.isBusy(busy.id)).toBe(true)

  expect(await handleAppRequest(h.handlers, 'deleteHistoryEntry', { id: busy.id })).toMatchObject({
    ok: false,
  })

  expect(
    await handleAppRequest(h.handlers, 'deleteHistoryEntry', { id: inProgress }),
  ).toMatchObject({ ok: false })

  expect(h.historyManagement.storage()).toEqual({ bytes: 20, files: 4 })

  expect(await handleAppRequest(h.handlers, 'deleteHistoryAudio', undefined)).toMatchObject({
    ok: true,
  })

  expect(h.history.get(settled.id)).toMatchObject({ finalText: 'Café mañana', audioPath: null })
  expect(h.history.get(failed)).toMatchObject({ state: 'failed', audioPath: null })
  expect(h.history.get(cancel)).toMatchObject({ state: 'cancelled', audioPath: null })
  expect(h.usage.list()[0]?.text).toBe('private raw')
  expect(h.historyManagement.storage()).toEqual({ bytes: 5, files: 1 })
  expect(await handleAppRequest(h.handlers, 'clearHistory', undefined)).toMatchObject({ ok: true })
  expect(h.history.get(settled.id)).toBeNull()
  expect(h.history.get(failed)).toBeNull()
  expect(h.history.get(cancel)).toBeNull()
  expect(h.history.get(inProgress)).not.toBeNull()
  expect(h.history.get(busy.id)).not.toBeNull()
  expect(h.usage.list()[0]).toMatchObject({ text: '', costUsd: 0.01, words: 2, audioSeconds: 5 })
  pending.resolve('Clean.')
  await run
  expect(await readFile(join(h.directory, 'orphan.webm'), 'utf8')).toBe('orphan')
})

test('clearing many dictations notifies history and usage once, and flush deletes the rest after one failure', async () => {
  const failing = new Set<string>()

  const h = await harness({
    removeAudio(path) {
      if (failing.has(path)) throw new Error('Permission denied')
    },
  })

  const rows = [delivered(h), delivered(h), delivered(h)]
  let historyChanges = 0
  let usageChanges = 0

  h.history.subscribe(() => historyChanges++)
  h.usage.subscribe(() => usageChanges++)
  h.historyManagement.clear()
  expect([historyChanges, usageChanges]).toEqual([1, 1])
  expect(rows.map((row) => h.history.get(row.id))).toEqual([null, null, null])

  const [first, second] = [delivered(h), delivered(h)]

  failing.add(recordingPath(h.directory, first.id))
  h.historyManagement.deleteEntry(first.id)
  h.historyManagement.deleteEntry(second.id)
  expect(() => h.historyManagement.flush()).not.toThrow()
  h.history.restore(first.id)
  expect(h.history.get(first.id)).not.toBeNull()
  h.history.restore(second.id)
  expect(h.history.get(second.id)).toBeNull()
})

test('reveal uses the canonical recording path, refuses missing files, and strict IPC rejects renderer paths', async () => {
  const h = await harness()
  const row = delivered(h)
  const path = recordingPath(h.directory, row.id)

  expect(await handleAppRequest(h.handlers, 'revealHistoryAudio', { id: row.id })).toMatchObject({
    ok: false,
  })

  await writeFile(path, 'audio')

  expect(await handleAppRequest(h.handlers, 'revealHistoryAudio', { id: row.id })).toMatchObject({
    ok: true,
  })

  expect(h.showItemInFolder).toHaveBeenCalledExactlyOnceWith(path)

  expect(
    await handleAppRequest(h.handlers, 'revealHistoryAudio', { id: row.id, path: '/private/key' }),
  ).toMatchObject({ ok: false })
})

test('a file deletion error leaves history and usage unchanged for a retry', async () => {
  let fail = true

  const h = await harness({
    removeAudio() {
      if (fail) throw new Error('Permission denied')
    },
  })

  const row = delivered(h)

  usageFor(h, row.id)

  expect(await handleAppRequest(h.handlers, 'clearHistory', undefined)).toMatchObject({
    ok: false,
    error: 'Permission denied',
  })

  expect(h.history.get(row.id)).not.toBeNull()
  expect(h.usage.list()[0]?.text).toBe('private raw')
  fail = false
  h.historyManagement.clear()
  expect(h.history.get(row.id)).toBeNull()
})

test('failed rows search their raw transcript but do not match app or project filters', async () => {
  const h = await harness()
  const id = sessionId.parse(crypto.randomUUID())

  h.history.record({
    id,
    seq: 1,
    startedAt: 1,
    stoppedAt: 1001,
    state: 'failed',
    step: 'transcribing',
    audioPath: 'kept.webm',
    error: 'offline',
  })

  h.history.saveTranscript(id, 'Résumé mañana')

  expect(
    await handleAppRequest(h.handlers, 'listHistory', { ...query, search: 'RESUME' }),
  ).toMatchObject({ ok: true, value: { total: 1, entries: [{ id, rawText: null, words: 2 }] } })

  expect(
    await handleAppRequest(h.handlers, 'listHistory', { ...query, apps: ['test.app'] }),
  ).toMatchObject({ ok: true, value: { total: 0 } })

  expect(
    await handleAppRequest(h.handlers, 'listHistory', { ...query, projects: ['Project'] }),
  ).toMatchObject({ ok: true, value: { total: 0 } })
})

test('re-transcription errors reach IPC and preserve text, and hasAudio reflects external file removal', async () => {
  const h = await harness()
  const row = delivered(h)
  const before = h.history.get(row.id)
  const path = recordingPath(h.directory, row.id)

  h.pipeline.transcribe.mockRejectedValue(new Error('Transcription unavailable'))

  expect(
    await handleAppRequest(h.handlers, 'runHistoryAction', { id: row.id, action: 'transcribe' }),
  ).toEqual({ ok: false, error: 'Transcription unavailable' })

  expect(h.history.get(row.id)).toEqual(before)
  await writeFile(path, 'audio')

  expect(await handleAppRequest(h.handlers, 'listHistory', query)).toMatchObject({
    ok: true,
    value: { entries: [{ hasAudio: true, actions: ['transcribe'] }] },
  })

  await rm(path)

  expect(await handleAppRequest(h.handlers, 'listHistory', query)).toMatchObject({
    ok: true,
    value: { entries: [{ hasAudio: false, actions: [] }] },
  })
})

test('a cancelled row can be transcribed while it has its audio or a paid transcript', async () => {
  const h = await harness()
  const id = cancelled(h)
  const path = recordingPath(h.directory, id)

  const entry = async () => {
    const reply = await handleAppRequest(h.handlers, 'listHistory', query)

    return reply.ok && reply.value
  }

  await writeFile(path, 'audio')

  expect(await entry()).toMatchObject({
    entries: [{ id, state: 'cancelled', text: null, hasAudio: true, actions: ['retry'] }],
  })

  await rm(path)
  expect(await entry()).toMatchObject({ entries: [{ hasAudio: false, actions: [] }] })
  h.history.saveTranscript(id, 'paid raw')

  expect(await entry()).toMatchObject({
    entries: [{ text: 'paid raw', hasAudio: false, actions: ['retry'] }],
  })
})

const hour = 60 * 60 * 1000
const day = 24 * hour

test('audio retention deletes expired recordings, failed and cancelled ones too, at once and as others expire', async () => {
  const h = await harness()
  const now = Date.now()
  const old = delivered(h, { startedAt: now - 8 * day })
  const expiring = delivered(h, { startedAt: now - 7 * day + hour / 2 })
  const recent = delivered(h, { startedAt: now - day })
  const cancel = cancelled(h, now - 8 * day)
  const failed = sessionId.parse(crypto.randomUUID())

  h.history.record({
    id: failed,
    seq: 1,
    startedAt: now - 8 * day,
    stoppedAt: now - 8 * day + 1000,
    state: 'failed',
    step: 'transcribing',
    audioPath: 'failed.webm',
    error: 'offline',
  })

  for (const id of [old.id, expiring.id, recent.id, failed, cancel])
    await writeFile(recordingPath(h.directory, id), 'audio')

  const recordings = async () =>
    (await readdir(h.directory)).filter((name) => name.endsWith('.webm')).sort()

  const files = (...ids: string[]) => ids.map((id) => `${id}.webm`).sort()

  vi.useFakeTimers({ now })
  disposals.push(startAudioRetention(h.settings, h.historyManagement))
  vi.advanceTimersByTime(hour / 4)
  await handleAppRequest(h.handlers, 'saveAudioRetention', { audioRetentionDays: null })
  expect(await recordings()).toEqual(files(old.id, expiring.id, recent.id, failed, cancel))

  expect(
    await handleAppRequest(h.handlers, 'saveAudioRetention', { audioRetentionDays: 7 }),
  ).toMatchObject({ ok: true, value: { audioRetentionDays: 7 } })

  expect(await recordings()).toEqual(files(expiring.id, recent.id))
  expect(h.history.get(old.id)).toMatchObject({ finalText: 'Café mañana', audioPath: null })
  expect(h.history.get(failed)).toMatchObject({ state: 'failed', audioPath: null })
  expect(h.history.get(cancel)).toMatchObject({ state: 'cancelled', audioPath: null })

  vi.advanceTimersByTime(hour)
  expect(await recordings()).toEqual(files(recent.id))
})

test('audio retention skips a recording it cannot delete and tries it again an hour later', async () => {
  let locked = ''

  const h = await harness({
    removeAudio(path) {
      if (path === locked) throw new Error('Permission denied')
    },
  })

  const stuck = delivered(h)
  const other = delivered(h, { startedAt: 2 })

  locked = recordingPath(h.directory, stuck.id)
  await h.settings.update({ audioRetentionDays: 7 })
  vi.useFakeTimers()
  disposals.push(startAudioRetention(h.settings, h.historyManagement))
  expect(h.history.get(stuck.id)?.audioPath).not.toBeNull()
  expect(h.history.get(other.id)?.audioPath).toBeNull()

  locked = ''
  vi.advanceTimersByTime(hour)
  expect(h.history.get(stuck.id)?.audioPath).toBeNull()
})

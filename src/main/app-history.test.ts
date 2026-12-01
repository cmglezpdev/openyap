import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { sessionId } from '@shared/session'
import { createAppHandlers, handleAppRequest } from './app-handlers'
import { createHistoryManagement } from './history-management'
import { recordingPath } from './audio-files'
import { createHistoryActions } from './history-actions'
import { createDictation } from './dictation/dictation'
import { providers } from './providers'
import { createSecretStore } from './secrets/store'
import { testCipher } from './secrets/test-cipher'
import { openDatabase } from './storage/database'
import { createHistory, recordHistory } from './storage/history'
import { createUsage } from './storage/usage'
import { createSettingsStore } from './storage/settings'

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

  const handlers = createAppHandlers({
    settings,
    secrets,
    providers,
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
      dictionary: ['  OpenYap ', 'OpenYap', 'openyap'],
    }),
  ).toMatchObject({ ok: true, value: { dictionary: ['OpenYap', 'openyap'] } })

  expect(
    await handleAppRequest(h.handlers, 'saveProjectRules', {
      projectRules: [{ bundleId: 'app', pattern: '* — {project}' }],
    }),
  ).toMatchObject({ ok: true })

  expect((await createSettingsStore(h.directory)).get()).toMatchObject({
    cleanupPrompt: 'Fix punctuation.',
    dictionary: ['OpenYap', 'openyap'],
    projectRules: [{ bundleId: 'app', pattern: '* — {project}' }],
  })

  for (const input of ['', ' '.repeat(10), 'x'.repeat(20001)])
    expect(
      await handleAppRequest(h.handlers, 'saveCleanupPrompt', { cleanupPrompt: input }),
    ).toMatchObject({ ok: false })
  for (const dictionary of [[''], ['x'.repeat(101)], Array.from({ length: 1001 }, () => 'word')])
    expect(await handleAppRequest(h.handlers, 'saveDictionary', { dictionary })).toMatchObject({
      ok: false,
    })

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
          actions: ['clean', 'transcribe'],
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
      entries: [{ id, state: 'recovered', text: 'raw', target: null, actions: ['transcribe'] }],
    },
  })

  expect(await handleAppRequest(h.handlers, 'copyHistoryText', { id })).toMatchObject({ ok: true })
  expect(h.copyText).toHaveBeenCalledExactlyOnceWith('raw')
})


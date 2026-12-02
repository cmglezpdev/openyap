import type { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { openDatabase } from './storage/database'
import { createUsage } from './storage/usage'
import { createHistory } from './storage/history'
import { createHistoryManagement } from './history-management'
import { createHistoryActions } from './history-actions'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { requests, requestNames } from '@shared/app-ipc'
import { defaultHotkeys } from '@shared/hotkeys'
import type { Shortcut } from '@shared/hotkeys'
import type { Request, RequestInput } from '@shared/app-ipc'
import {
  createAppHandlers as buildAppHandlers,
  handleAppRequest,
  pruneUnusedKeys,
} from './app-handlers'
import { createCaptureController } from './capture-controller'
import { createDictation } from './dictation/dictation'
import { createPipeline } from './pipeline'
import { providers } from './providers'
import { providerServer } from './providers/test-server'
import { createSecretStore } from './secrets/store'
import { testCipher } from './secrets/test-cipher'
import { requestFixture } from './request-fixture'
import { createSettingsStore } from './storage/settings'

const databases: { database: DatabaseSync; directory: string }[] = []

afterEach(() => {
  for (const { database, directory } of databases.splice(0)) {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

function createAppHandlers(
  deps: Omit<
    Parameters<typeof buildAppHandlers>[0],
    'history' | 'historyWarning' | 'actions' | 'copyText' | 'usage' | 'historyManagement'
  >,
) {
  const directory = mkdtempSync(join(tmpdir(), 'openyap-handler-'))
  const { db: database, warning: historyWarning } = openDatabase(directory)

  databases.push({ database, directory })

  const history = createHistory(database)

  const pipeline = createPipeline({
    ...deps,
    recordUsage: () => {},
    readFile: async () => new Uint8Array([1]),
  })

  const usage = createUsage(database)

  const actions = createHistoryActions({
    ...deps,
    history,
    pipeline,
    recordingPath: (id) => `${id}.webm`,
  })

  return buildAppHandlers({
    ...deps,
    history,
    historyWarning,
    usage,
    actions,
    historyManagement: createHistoryManagement({
      history,
      usage,
      actions,
      recordingPath: (id) => join(directory, `${id}.webm`),
      showItemInFolder() {},
    }),
    copyText: async () => {},
  })
}

test('no IPC channel returns a stored key', async () => {
  const key = 'private-ipc-key-9876'
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))
  const server = await providerServer('openai-compatible', { error: `Provider rejected ${key}` })

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })

    const ref = await secrets.add(key, {
      provider: 'openai-compatible',
      origin: new URL(server.url).origin,
    })

    const handlers = createAppHandlers({
      platform: { accessibility: () => 'granted', requestAccessibility() {} },
      hotkeys: { suspend() {} },
      settings,
      secrets,
      providers,
    })

    const config = {
      provider: 'openai-compatible',
      baseUrl: server.url,
      keyRef: ref,
      model: 'whisper-1',
    } as const

    await settings.update({ models: { transcription: config, cleanup: config } })

    const values = {
      key,
      role: 'transcription',
      config,
      hotkeys: defaultHotkeys,
      provider: 'openai-compatible',
      baseUrl: server.url,
      keyRef: ref,
    }

    const replies: unknown[] = []

    async function checkRequest<K extends Request>(name: K): Promise<void> {
      const input = requests[name].input.parse(
        requestFixture(requests[name].input, values),
      ) as RequestInput<K>

      const direct = await handlers[name](input).then(
        (value) => ({ ok: true, value }),
        (error: unknown) => ({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }),
      )

      replies.push(direct, await handleAppRequest(handlers, name, input))
    }

    for (const name of requestNames) await checkRequest(name)
    const serialized = JSON.stringify(replies)

    expect(serialized).not.toContain(key)
    expect(serialized).toContain('9876')
    expect(serialized).toContain('HTTP 400')
    expect(replies.at(-1)).toMatchObject({ ok: false })

    const dictation = createDictation({
      ...createPipeline({
        settings,
        secrets,
        readFile: async () => new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]),
        providers,
        recordUsage: () => {},
      }),
      deliver: async () => ({
        bundleId: 'test.app',
        appName: 'Test',
        windowTitle: null,
        project: null,
      }),
    })

    const broadcasts: unknown[] = []

    const controller = createCaptureController({
      dictation,
      settings,
      saveAudio: async () => 'failed.webm',
      sendCommand: () => {},
      publish: (snapshot) => {
        broadcasts.push(structuredClone(snapshot))
      },
    })

    dictation.start()
    dictation.stop('failed.webm')

    await vi.waitFor(() =>
      expect(dictation.getState().sessions[0]).toMatchObject({
        state: 'failed',
        error: 'HTTP 400: Provider rejected ••••',
        audioPath: 'failed.webm',
      }),
    )

    expect(JSON.stringify(broadcasts)).not.toContain(key)
    expect(JSON.stringify(broadcasts)).toContain('••••')
    expect(JSON.stringify(broadcasts)).toContain('"notice":{"kind":"error"')
    controller.dispose()
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('a key added for one role survives saving the other role, and unused keys are pruned at startup', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })

    const handlers = createAppHandlers({
      platform: { accessibility: () => 'granted', requestAccessibility() {} },
      hotkeys: { suspend() {} },
      settings,
      secrets,
      providers,
    })

    const first = await handlers.addKey({
      key: 'first-key-1111',
      provider: 'gateway',
      baseUrl: null,
    })

    const second = await handlers.addKey({
      key: 'second-key-2222',
      provider: 'gateway',
      baseUrl: null,
    })

    await handlers.saveModelConfig({
      role: 'transcription',
      config: { provider: 'gateway', baseUrl: null, keyRef: first.ref, model: 'model' },
    })

    const saved = await handlers.saveModelConfig({
      role: 'cleanup',
      config: { provider: 'gateway', baseUrl: null, keyRef: second.ref, model: 'model' },
    })

    expect(saved.keys).toEqual([first, second])
    await handlers.saveModelConfig({ role: 'cleanup', config: null })
    await pruneUnusedKeys(await createSettingsStore(directory), secrets)
    expect(await secrets.list()).toEqual([first])

    await expect(
      handlers.saveModelConfig({
        role: 'cleanup',
        config: { provider: 'gateway', baseUrl: null, keyRef: second.ref, model: 'model' },
      }),
    ).rejects.toThrow('Stored key is missing')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('startup pruning keeps every key when the settings file is missing or invalid', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))

  try {
    const secrets = createSecretStore({ directory, cipher: testCipher() })
    const ref = await secrets.add('kept-key-4321', { provider: 'gateway' })

    await pruneUnusedKeys(await createSettingsStore(directory), secrets)
    await writeFile(join(directory, 'settings.json'), '{ not json')
    await pruneUnusedKeys(await createSettingsStore(directory), secrets)
    await writeFile(join(directory, 'settings.json'), JSON.stringify({ unknown: true }))
    await pruneUnusedKeys(await createSettingsStore(directory), secrets)

    expect(await secrets.list()).toEqual([
      { ref, lastFour: '4321', binding: { provider: 'gateway' } },
    ])

    await writeFile(join(directory, 'settings.json'), JSON.stringify({ pillPosition: null }))
    await pruneUnusedKeys(await createSettingsStore(directory), secrets)

    expect(await secrets.list()).toEqual([
      { ref, lastFour: '4321', binding: { provider: 'gateway' } },
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('app requests validate inputs and outputs before replying', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })

    const handlers = createAppHandlers({
      platform: { accessibility: () => 'granted', requestAccessibility() {} },
      hotkeys: { suspend() {} },
      settings,
      secrets,
      providers,
    })

    expect(
      await handleAppRequest(handlers, 'addKey', { key: 'test-key', extra: true }),
    ).toMatchObject({ ok: false })

    expect(await secrets.list()).toEqual([])

    expect(
      await handleAppRequest(
        {
          ...handlers,
          getSettings: async () => ({ ...(await handlers.getSettings(undefined)), extra: true }),
        },
        'getSettings',
        undefined,
      ),
    ).toMatchObject({ ok: false })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test.each(['{ not json', '{"unknown":true}'])(
  'invalid settings survive launch, pill drag, quit, and relaunch without losing keys: %s',
  async (invalid) => {
    const directory = await mkdtemp(join(tmpdir(), 'openyap-recovery-'))

    try {
      const cipher = testCipher()
      const secrets = createSecretStore({ directory, cipher })

      const refs = await Promise.all([
        secrets.add('first-1111', { provider: 'gateway' }),
        secrets.add('second-2222', { provider: 'gateway' }),
      ])

      await writeFile(join(directory, 'settings.json'), invalid)

      const firstLaunch = await createSettingsStore(directory)

      await pruneUnusedKeys(firstLaunch, secrets)
      await firstLaunch.update({ pillPosition: { x: 20, y: 40 } })
      await firstLaunch.flush()

      const nextSecrets = createSecretStore({ directory, cipher })

      await pruneUnusedKeys(await createSettingsStore(directory), nextSecrets)
      expect((await nextSecrets.list()).map((key) => key.ref)).toEqual(refs)

      const backup = (await readdir(directory)).find((name) =>
        /^settings\.invalid-.+\.json$/.test(name),
      )

      expect(backup).toBeDefined()
      expect(await readFile(join(directory, backup ?? ''), 'utf8')).toBe(invalid)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  },
)

test('an unreadable legacy key stays visible while Add, Save, and Clear reply ok after persisting', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))

  try {
    const broken = crypto.randomUUID()

    await writeFile(
      join(directory, 'secrets.json'),
      JSON.stringify({ [broken]: Buffer.from('unreadable').toString('base64') }),
    )

    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })

    const handlers = createAppHandlers({
      platform: { accessibility: () => 'granted', requestAccessibility() {} },
      hotkeys: { suspend() {} },
      settings,
      secrets,
      providers,
    })

    expect(await handleAppRequest(handlers, 'getSettings', undefined)).toMatchObject({
      ok: true,
      value: { keys: [{ ref: broken, lastFour: null }] },
    })

    const added = await handleAppRequest(handlers, 'addKey', {
      key: 'replacement-5678',
      provider: 'gateway',
      baseUrl: null,
    })

    expect(added.ok).toBe(true)
    if (!added.ok) throw new Error('Key addition failed')

    const config = { provider: 'gateway', baseUrl: null, keyRef: added.value.ref, model: 'model' }

    expect(
      await handleAppRequest(handlers, 'saveModelConfig', { role: 'transcription', config }),
    ).toMatchObject({ ok: true })

    expect((await createSettingsStore(directory)).get().models.transcription).toEqual(config)

    expect(
      await handleAppRequest(handlers, 'saveModelConfig', { role: 'transcription', config: null }),
    ).toMatchObject({ ok: true })

    expect((await createSettingsStore(directory)).get().models.transcription).toBeNull()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('Gateway IPC rejects a custom base URL for listing and saving before provider access', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))

  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })
    const added = await secrets.add('fixture-1234', { provider: 'gateway' })
    const gateway = vi.fn(providers.gateway)

    const handlers = createAppHandlers({
      platform: { accessibility: () => 'granted', requestAccessibility() {} },
      hotkeys: { suspend() {} },
      settings,
      secrets,
      providers: { ...providers, gateway },
    })

    const source = { provider: 'gateway', baseUrl: 'https://other.example/v1', keyRef: added }

    expect(await handleAppRequest(handlers, 'listModels', source)).toMatchObject({ ok: false })

    expect(
      await handleAppRequest(handlers, 'saveModelConfig', {
        role: 'transcription',
        config: { ...source, model: 'model' },
      }),
    ).toMatchObject({ ok: false })

    await expect(handlers.listModels({ ...source, provider: 'gateway' })).rejects.toThrow(
      'Gateway does not accept a base URL',
    )

    expect(gateway).not.toHaveBeenCalled()
    expect(settings.get().models.transcription).toBeNull()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('saving hotkeys stores them, rejects a conflict with its message, and suspending reaches the platform', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))

  try {
    const settings = await createSettingsStore(directory)
    const suspend = vi.fn()

    const handlers = createAppHandlers({
      platform: { accessibility: () => 'granted', requestAccessibility() {} },
      hotkeys: { suspend },
      settings,
      secrets: createSecretStore({ directory, cipher: testCipher() }),
      providers,
    })

    expect((await handlers.getSettings(undefined)).hotkeys).toEqual(defaultHotkeys)

    const option: Shortcut = { kind: 'chord', keyCode: 40, modifiers: ['option'] }
    const saved = await handlers.saveHotkeys({ hotkeys: { toggle: option, hold: null } })

    expect(saved.hotkeys).toEqual({ toggle: option, hold: null })
    expect(settings.get().hotkeys).toEqual(saved.hotkeys)

    expect(
      await handleAppRequest(handlers, 'saveHotkeys', {
        hotkeys: { toggle: option, hold: option },
      }),
    ).toEqual({ ok: false, error: 'Toggle and Hold cannot use the same shortcut.' })

    expect(
      await handleAppRequest(handlers, 'saveHotkeys', {
        hotkeys: { toggle: { kind: 'chord', keyCode: 40, modifiers: [] }, hold: null },
      }),
    ).toMatchObject({ ok: false })

    expect(settings.get().hotkeys).toEqual(saved.hotkeys)
    await handleAppRequest(handlers, 'suspendHotkeys', { suspended: true })
    expect(suspend).toHaveBeenCalledWith(true)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('pause media defaults on and its IPC saves a boolean durably', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-media-'))

  try {
    const settings = await createSettingsStore(directory)

    const handlers = createAppHandlers({
      platform: { accessibility: () => 'granted', requestAccessibility() {} },
      hotkeys: { suspend() {} },
      settings,
      secrets: createSecretStore({ directory, cipher: testCipher() }),
      providers,
    })

    expect((await handlers.getSettings(undefined)).pauseMedia).toBe(true)

    expect(await handleAppRequest(handlers, 'savePauseMedia', { pauseMedia: false })).toMatchObject(
      { ok: true, value: { pauseMedia: false } },
    )

    expect((await createSettingsStore(directory)).get().pauseMedia).toBe(false)

    expect(
      await handleAppRequest(handlers, 'savePauseMedia', { pauseMedia: 'false' }),
    ).toMatchObject({ ok: false })

    expect(settings.get().pauseMedia).toBe(false)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('appearance and sidebar requests persist independently and reject invalid choices', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-appearance-'))

  try {
    const settings = await createSettingsStore(directory)

    const handlers = createAppHandlers({
      platform: { accessibility: () => 'granted', requestAccessibility() {} },
      hotkeys: { suspend() {} },
      settings,
      secrets: createSecretStore({ directory, cipher: testCipher() }),
      providers,
    })

    expect(await handleAppRequest(handlers, 'saveTheme', { theme: 'noise' })).toMatchObject({
      ok: true,
      value: { theme: 'noise', sidebarOpen: true },
    })

    expect(
      await handleAppRequest(handlers, 'saveSidebarOpen', { sidebarOpen: false }),
    ).toMatchObject({
      ok: true,
      value: { theme: 'noise', sidebarOpen: false },
    })

    expect((await createSettingsStore(directory)).get()).toMatchObject({
      theme: 'noise',
      sidebarOpen: false,
    })

    expect(await handleAppRequest(handlers, 'saveTheme', { theme: 'near-black' })).toMatchObject({
      ok: false,
    })

    expect(settings.get()).toMatchObject({ theme: 'noise', sidebarOpen: false })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

import type { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { openDatabase } from '@main/storage/database'
import { createUsage } from '@main/storage/usage'
import { createHistory } from '@main/storage/history'
import { createHistoryManagement } from '@main/history/management'
import { createHistoryActions } from '@main/history/actions'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { aboutLinks, requests, requestNames } from '@shared/app-ipc'
import { defaultHotkeys } from '@shared/hotkeys'
import type { Shortcut } from '@shared/hotkeys'
import type { Request, RequestInput } from '@shared/app-ipc'
import { createAppHandlers as buildAppHandlers, handleAppRequest } from './app-handlers'
import { createCaptureController } from '@main/capture/controller'
import { createDictation } from '@main/dictation/dictation'
import { createPipeline } from '@main/models/pipeline'
import { createSavedModels } from '@main/models/saved-models'
import { providers } from '@main/providers'
import { providerServer } from '@main/providers/test-server'
import { createSecretStore } from '@main/secrets/store'
import { testCipher } from '@main/secrets/test-cipher'
import { requestFixture } from './request-fixture'
import { createSettingsStore } from '@main/storage/settings'
import { savedDictionary } from '@shared/dictionary/schema'
import { createTelemetry } from '@main/telemetry/telemetry'
import { errorMessage } from '@shared/lib/error-message'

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
    | 'history'
    | 'pipeline'
    | 'savedModels'
    | 'historyWarning'
    | 'actions'
    | 'copyText'
    | 'usage'
    | 'historyManagement'
    | 'updater'
    | 'version'
    | 'microphone'
    | 'toggleDictation'
    | 'loginItem'
    | 'telemetry'
    | 'openExternal'
  > &
    Partial<
      Pick<
        Parameters<typeof buildAppHandlers>[0],
        'updater' | 'version' | 'loginItem' | 'openExternal'
      >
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

  let openAtLogin = false

  return buildAppHandlers({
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
    ...deps,
    pipeline,
    savedModels: createSavedModels(deps),
    history,
    historyWarning,
    usage,
    telemetry: createTelemetry({
      db: database,
      settings: deps.settings,
      version: '0.0.1',
      key: 'phc_test',
      enabled: false,
    }),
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
      name: 'Test key',
      ref,
      text: 'hello',
      prompt: 'Clean.',
      dictionary: [{ id: 'general', name: 'General', words: [] }],
      audio: new Uint8Array([1, 2, 3]),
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
          error: errorMessage(error),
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
      forSession: () => [],
      pasteLast: async () => {},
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

test('keys survive saving either role and unused keys survive restarts', async () => {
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
      name: 'First',
      key: 'first-key-1111',
      provider: 'gateway',
      baseUrl: null,
    })

    const second = await handlers.addKey({
      name: 'Second',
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

    expect(await createSecretStore({ directory, cipher: testCipher() }).list()).toEqual([
      first,
      second,
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('after a damaged secrets file, a key added again reconnects the models of its server', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))
  const platform = { accessibility: () => 'granted' as const, requestAccessibility() {} }

  try {
    const before = createAppHandlers({
      platform,
      hotkeys: { suspend() {} },
      settings: await createSettingsStore(directory),
      secrets: createSecretStore({ directory, cipher: testCipher() }),
      providers,
    })

    const gateway = await before.addKey({
      name: 'Gateway',
      key: 'gateway-key-1111',
      provider: 'gateway',
      baseUrl: null,
    })

    const custom = await before.addKey({
      name: 'Custom',
      key: 'custom-key-2222',
      provider: 'openai-compatible',
      baseUrl: 'https://example.test/v1',
    })

    const transcription = {
      provider: 'gateway' as const,
      baseUrl: null,
      keyRef: gateway.ref,
      model: 'model',
    }

    const cleanup = {
      provider: 'openai-compatible' as const,
      baseUrl: 'https://example.test/v1',
      keyRef: custom.ref,
      model: 'model',
    }

    await before.saveModelConfig({ role: 'transcription', config: transcription })
    await before.saveModelConfig({ role: 'cleanup', config: cleanup })
    await writeFile(join(directory, 'secrets.json'), '{')

    const settings = await createSettingsStore(directory)

    const after = createAppHandlers({
      platform,
      hotkeys: { suspend() {} },
      settings,
      secrets: createSecretStore({ directory, cipher: testCipher() }),
      providers,
    })

    const added = await after.addKey({
      name: 'Gateway again',
      key: 'gateway-key-3333',
      provider: 'gateway',
      baseUrl: null,
    })

    expect(settings.get().models).toEqual({
      transcription: { ...transcription, keyRef: added.ref },
      cleanup,
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a key added after a loss leaves roles that lost different keys, and a failed reconnection keeps the key', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))
  const platform = { accessibility: () => 'granted' as const, requestAccessibility() {} }

  const start = async () => {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })

    const handlers = createAppHandlers({
      platform,
      hotkeys: { suspend() {} },
      settings,
      secrets,
      providers,
    })

    return { settings, secrets, handlers }
  }

  const gatewayKey = (name: string) =>
    ({ name, key: `${name}-key-1234`, provider: 'gateway', baseUrl: null }) as const

  try {
    const before = await start()
    const update = vi.spyOn(before.settings, 'update')
    const first = await before.handlers.addKey(gatewayKey('first'))
    const second = await before.handlers.addKey(gatewayKey('second'))

    expect(update).not.toHaveBeenCalled()

    const config = { provider: 'gateway', baseUrl: null, model: 'model' } as const

    await before.handlers.saveModelConfig({
      role: 'transcription',
      config: { ...config, keyRef: first.ref },
    })

    await before.handlers.saveModelConfig({
      role: 'cleanup',
      config: { ...config, keyRef: second.ref },
    })

    const models = before.settings.get().models

    await writeFile(join(directory, 'secrets.json'), '{')

    const after = await start()

    await after.handlers.addKey(gatewayKey('third'))
    expect(after.settings.get().models).toEqual(models)

    await after.handlers.saveModelConfig({ role: 'cleanup', config: null })
    vi.spyOn(after.settings, 'update').mockRejectedValueOnce(new Error('Write failed'))

    const kept = await after.handlers.addKey(gatewayKey('fourth'))

    expect(after.settings.get().models.transcription).toEqual(models.transcription)
    expect(await after.secrets.read(kept.ref, config)).toBe('fourth-key-1234')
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

      await firstLaunch.update({ pillPosition: { x: 20, y: 40 } })
      await firstLaunch.flush()

      const nextSecrets = createSecretStore({ directory, cipher })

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
      name: 'Replacement',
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

    const saved = await handlers.saveHotkeys({
      hotkeys: { ...defaultHotkeys, pasteLast: null, toggle: option, hold: null, cancel: null },
    })

    expect(saved.hotkeys).toEqual({
      ...defaultHotkeys,
      toggle: option,
      hold: null,
      cancel: null,
      pasteLast: null,
    })

    expect(settings.get().hotkeys).toEqual(saved.hotkeys)

    expect(
      await handleAppRequest(handlers, 'saveHotkeys', {
        hotkeys: { pasteLast: null, toggle: option, hold: option },
      }),
    ).toEqual({ ok: false, error: 'Toggle and Hold cannot use the same shortcut.' })

    expect(
      await handleAppRequest(handlers, 'saveHotkeys', {
        hotkeys: {
          pasteLast: null,
          toggle: { kind: 'chord', keyCode: 40, modifiers: [] },
          hold: null,
        },
      }),
    ).toMatchObject({ ok: false })

    expect(settings.get().hotkeys).toEqual(saved.hotkeys)
    await handleAppRequest(handlers, 'suspendHotkeys', { suspended: true })
    expect(suspend).toHaveBeenCalledWith(true)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('open at login defaults off, reads the login item, and rejects invalid or unapplied changes', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-login-'))

  try {
    const settings = await createSettingsStore(directory)

    const deps = {
      platform: { accessibility: () => 'granted' as const, requestAccessibility() {} },
      hotkeys: { suspend() {} },
      settings,
      secrets: createSecretStore({ directory, cipher: testCipher() }),
      providers,
    }

    expect(await handleAppRequest(createAppHandlers(deps), 'getSettings', undefined)).toMatchObject(
      {
        ok: true,
        value: { openAtLogin: false },
      },
    )

    let openAtLogin = false

    const loginItem = {
      get: () => openAtLogin,
      set(value: boolean) {
        openAtLogin = value
      },
      openedAtLogin: () => false,
    }

    const handlers = createAppHandlers({ ...deps, loginItem })

    expect(
      await handleAppRequest(handlers, 'saveOpenAtLogin', { openAtLogin: true }),
    ).toMatchObject({
      ok: true,
      value: { openAtLogin: true },
    })

    expect(loginItem.get()).toBe(true)

    expect(
      await handleAppRequest(handlers, 'saveOpenAtLogin', { openAtLogin: 'true' }),
    ).toMatchObject({ ok: false })

    expect(loginItem.get()).toBe(true)

    loginItem.set(false)

    expect(await handleAppRequest(handlers, 'getSettings', undefined)).toMatchObject({
      ok: true,
      value: { openAtLogin: false },
    })

    const unchanged = createAppHandlers({ ...deps, loginItem: { ...loginItem, set() {} } })

    expect(await handleAppRequest(unchanged, 'saveOpenAtLogin', { openAtLogin: true })).toEqual({
      ok: false,
      error: 'macOS did not change the login item. Check System Settings > General > Login Items.',
    })

    expect(settings.get()).not.toHaveProperty('openAtLogin')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test.each([
  { key: 'pauseMedia', request: 'savePauseMedia', initial: true },
  { key: 'keepCancelled', request: 'saveKeepCancelled', initial: false },
] as const)(
  '$key defaults to $initial and its IPC saves a boolean durably',
  async ({ key, request, initial }) => {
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

      expect((await handlers.getSettings(undefined))[key]).toBe(initial)

      expect(await handleAppRequest(handlers, request, { [key]: !initial })).toMatchObject({
        ok: true,
        value: { [key]: !initial },
      })

      expect((await createSettingsStore(directory)).get()[key]).toBe(!initial)

      expect(await handleAppRequest(handlers, request, { [key]: 'false' })).toMatchObject({
        ok: false,
      })

      expect(settings.get()[key]).toBe(!initial)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  },
)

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

async function keyTestEnvironment(directory: string, adapter = providers) {
  const settings = await createSettingsStore(directory)
  const secrets = createSecretStore({ directory, cipher: testCipher() })

  const handlers = createAppHandlers({
    settings,
    secrets,
    providers: adapter,
    platform: { accessibility: () => 'granted', requestAccessibility() {} },
    hotkeys: { suspend() {} },
  })

  return { settings, secrets, handlers }
}

test('key handlers persist names and replacement secrets without exposing plaintext', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-key-handlers-'))

  try {
    const { handlers, secrets } = await keyTestEnvironment(directory)

    const added = await handlers.addKey({
      name: 'Custom',
      key: 'old-key-1234',
      provider: 'openai-compatible',
      baseUrl: 'https://custom.example/v2///',
    })

    expect(added).toMatchObject({
      name: 'Custom',
      baseUrl: 'https://custom.example/v2',
      createdAt: expect.any(String),
      lastFour: '1234',
    })

    await expect(
      handlers.addKey({
        name: 'CUSTOM',
        key: 'duplicate-1234',
        provider: 'gateway',
        baseUrl: null,
      }),
    ).rejects.toThrow('Another key has this name')

    expect((await handlers.renameKey({ ref: added.ref, name: 'Renamed' })).keys[0]?.name).toBe(
      'Renamed',
    )

    const replaced = await handlers.replaceKey({ ref: added.ref, key: 'new-key-5678' })

    expect(replaced.keys[0]).toEqual({ ...added, name: 'Renamed', lastFour: '5678' })

    expect(
      await secrets.read(added.ref, {
        provider: 'openai-compatible',
        baseUrl: 'https://custom.example/v2',
      }),
    ).toBe('new-key-5678')

    expect(JSON.stringify(replaced)).not.toContain('new-key-5678')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test.each([false, true])(
  'deleting a key changes both roles durably and undo preserves subsequent edits, replacement=%s',
  async (useReplacement) => {
    const directory = await mkdtemp(join(tmpdir(), 'openyap-delete-key-'))

    try {
      const { handlers, secrets } = await keyTestEnvironment(directory)

      const first = await handlers.addKey({
        name: 'First',
        key: 'first-key-1111',
        provider: 'gateway',
        baseUrl: null,
      })

      const second = await handlers.addKey({
        name: 'Second',
        key: 'second-key-2222',
        provider: 'gateway',
        baseUrl: null,
      })

      const config = {
        provider: 'gateway',
        baseUrl: null,
        keyRef: first.ref,
        model: 'model',
      } as const

      await handlers.saveModelConfig({ role: 'transcription', config })
      await handlers.saveModelConfig({ role: 'cleanup', config: { ...config, model: 'cleanup' } })

      const removed = await handlers.deleteKey({
        ref: first.ref,
        replacement: useReplacement ? second.ref : null,
      })

      const expected = useReplacement ? { ...config, keyRef: second.ref } : null

      expect(removed.models.transcription).toEqual(expected)
      expect((await createSettingsStore(directory)).get().models.transcription).toEqual(expected)
      await expect(secrets.read(first.ref, config)).rejects.toThrow('Stored key is missing')

      const edited = { ...config, keyRef: second.ref, model: 'new-model' }

      await handlers.saveModelConfig({ role: 'cleanup', config: edited })

      const restored = await handlers.restoreKey({ ref: first.ref })

      expect(restored.models).toEqual({ transcription: config, cleanup: edited })
      expect(await secrets.read(first.ref, config)).toBe('first-key-1111')

      await expect(handlers.restoreKey({ ref: first.ref })).rejects.toThrow(
        'This key cannot be restored',
      )
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  },
)

test('delete rejects an incompatible replacement without changing keys or roles', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-key-source-'))

  try {
    const { handlers, settings } = await keyTestEnvironment(directory)

    const gateway = await handlers.addKey({
      name: 'Gateway',
      key: 'gateway-1234',
      provider: 'gateway',
      baseUrl: null,
    })

    const custom = await handlers.addKey({
      name: 'Custom',
      key: 'custom-1234',
      provider: 'openai-compatible',
      baseUrl: 'https://custom.example/v1',
    })

    const config = {
      provider: 'gateway',
      baseUrl: null,
      keyRef: gateway.ref,
      model: 'model',
    } as const

    await handlers.saveModelConfig({ role: 'transcription', config })

    await expect(handlers.deleteKey({ ref: gateway.ref, replacement: custom.ref })).rejects.toThrow(
      'Replacement key does not match this provider',
    )

    await expect(
      handlers.deleteKey({ ref: gateway.ref, replacement: gateway.ref }),
    ).rejects.toThrow('Choose another key')

    expect(settings.get().models.transcription).toEqual(config)
    expect((await handlers.getSettings(undefined)).keys).toHaveLength(2)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('failed settings persistence leaves a deleted key available and undo survives a retry', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-key-write-order-'))

  try {
    const { handlers, settings, secrets } = await keyTestEnvironment(directory)

    const key = await handlers.addKey({
      name: 'Key',
      key: 'key-value-1234',
      provider: 'gateway',
      baseUrl: null,
    })

    const config = { provider: 'gateway', baseUrl: null, keyRef: key.ref, model: 'model' } as const

    await handlers.saveModelConfig({ role: 'transcription', config })

    const update = vi.spyOn(settings, 'update').mockRejectedValueOnce(new Error('Write failed'))

    await expect(handlers.deleteKey({ ref: key.ref, replacement: null })).rejects.toThrow(
      'Write failed',
    )

    expect(await secrets.read(key.ref, config)).toBe('key-value-1234')
    await handlers.deleteKey({ ref: key.ref, replacement: null })
    update.mockRejectedValueOnce(new Error('Restore write failed'))
    await expect(handlers.restoreKey({ ref: key.ref })).rejects.toThrow('Restore write failed')
    expect(await secrets.read(key.ref, config)).toBe('key-value-1234')
    expect((await handlers.restoreKey({ ref: key.ref })).models.transcription).toEqual(config)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('removing the only key keeps the setup finished', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-setup-done-'))

  try {
    const { handlers } = await keyTestEnvironment(directory)

    expect((await handlers.getSettings(undefined)).setupDone).toBe(false)

    const key = await handlers.addKey({
      name: 'Gateway',
      key: 'key-value-1234',
      provider: 'gateway',
      baseUrl: null,
    })

    const config = { provider: 'gateway', baseUrl: null, keyRef: key.ref, model: 'model' } as const

    expect((await handlers.saveModelConfig({ role: 'transcription', config })).setupDone).toBe(true)

    const view = await handlers.deleteKey({ ref: key.ref, replacement: null })

    expect(view.models.transcription).toBeNull()
    expect(view.setupDone).toBe(true)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('concurrent model saves and deletes cannot persist a reference to a deleted key', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-key-race-'))

  try {
    const { handlers, settings } = await keyTestEnvironment(directory)

    const key = await handlers.addKey({
      name: 'Key',
      key: 'key-value-1234',
      provider: 'gateway',
      baseUrl: null,
    })

    const config = { provider: 'gateway', baseUrl: null, keyRef: key.ref, model: 'model' } as const

    await Promise.all([
      handlers.saveModelConfig({ role: 'transcription', config }),
      handlers.deleteKey({ ref: key.ref, replacement: null }),
    ])

    expect(settings.get().models.transcription).toBeNull()
    await handlers.restoreKey({ ref: key.ref })

    const results = await Promise.allSettled([
      handlers.deleteKey({ ref: key.ref, replacement: null }),
      handlers.saveModelConfig({ role: 'transcription', config }),
    ])

    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected'])
    expect((await createSettingsStore(directory)).get().models.transcription).toBeNull()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a settings read waits for a key and model change that is still saving', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-settings-pending-'))

  try {
    const { handlers } = await keyTestEnvironment(directory)

    const key = await handlers.addKey({
      name: 'Key',
      key: 'key-value-1234',
      provider: 'gateway',
      baseUrl: null,
    })

    const config = { provider: 'gateway', baseUrl: null, keyRef: key.ref, model: 'model' } as const
    const saving = handlers.saveModelConfig({ role: 'cleanup', config })
    const view = await handlers.getSettings(undefined)

    await saving

    expect(view.models.cleanup).toEqual(config)
    expect(view.keys.map(({ ref }) => ref)).toEqual([key.ref])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('prompt and transcription tests use saved models, unsaved prompt and dictionary, and record no usage', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-prompt-test-'))

  const server = await providerServer('gateway', {
    cleanupCost: '0.003',
    finalText: 'Test result.',
  })

  try {
    const { handlers, settings } = await keyTestEnvironment(directory, {
      ...providers,
      gateway: (connection) => providers.gateway({ ...connection, fetch: server.fetch }),
    })

    await expect(handlers.testCleanup({ text: 'hello', prompt: 'Test prompt.' })).rejects.toThrow(
      'Cleanup model is not configured',
    )

    await expect(handlers.transcribeSample({ audio: new Uint8Array([1]) })).rejects.toThrow(
      'Transcription model is not configured',
    )

    const key = await handlers.addKey({
      name: 'Key',
      key: 'test-key-1234',
      provider: 'gateway',
      baseUrl: null,
    })

    const config = {
      provider: 'gateway',
      baseUrl: null,
      keyRef: key.ref,
      model: 'cleanup-model',
    } as const

    await settings.update({
      dictionary: savedDictionary.parse([{ id: 'general', name: 'General', words: ['OpenYap'] }]),
      cleanupPrompt: 'Saved prompt.',
    })

    await handlers.saveModelConfig({ role: 'cleanup', config })

    await handlers.saveModelConfig({
      role: 'transcription',
      config: { ...config, model: 'whisper-1' },
    })

    const cleaned = await handlers.testCleanup({ text: 'hello', prompt: 'Unsaved prompt.' })

    expect(cleaned).toEqual({
      text: 'Test result.',
      elapsedMs: expect.any(Number),
      inputTokens: 10,
      outputTokens: 3,
      costUsd: 0.003,
    })

    expect(cleaned.elapsedMs).toBeGreaterThanOrEqual(0)
    expect(server.requests[0]?.body).toContain('Unsaved prompt.')
    expect(server.requests[0]?.body).toContain('OpenYap')
    expect(server.requests[0]?.body).not.toContain('Saved prompt.')

    expect(
      await handlers.transcribeSample({ audio: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]) }),
    ).toEqual({ text: 'hello open yap' })

    expect(server.requests[0]?.headers['ai-language-model-id']).toBe('cleanup-model')
    expect(server.requests[1]?.headers['ai-model-id']).toBe('whisper-1')
    expect(await handlers.listUsage(undefined)).toEqual([])
    expect(settings.get().cleanupPrompt).toBe('Saved prompt.')
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('a prompt test waits for a model change that is still saving', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-prompt-pending-'))
  const server = await providerServer('gateway', { finalText: 'Test result.' })

  try {
    const { handlers } = await keyTestEnvironment(directory, {
      ...providers,
      gateway: (connection) => providers.gateway({ ...connection, fetch: server.fetch }),
    })

    const key = await handlers.addKey({
      name: 'Key',
      key: 'test-key-1234',
      provider: 'gateway',
      baseUrl: null,
    })

    const config = {
      provider: 'gateway',
      baseUrl: null,
      keyRef: key.ref,
      model: 'old-model',
    } as const

    await handlers.saveModelConfig({ role: 'cleanup', config })

    const saving = handlers.saveModelConfig({
      role: 'cleanup',
      config: { ...config, model: 'new-model' },
    })

    await handlers.testCleanup({ text: 'hello', prompt: 'Clean.' })
    await saving

    expect(server.requests[0]?.headers['ai-language-model-id']).toBe('new-model')
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('Gateway listing is public and compatible listing requires a selected, bound key', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-catalog-'))
  const server = await providerServer('gateway')

  try {
    const { handlers } = await keyTestEnvironment(directory, {
      ...providers,
      gateway: (connection) => providers.gateway({ ...connection, fetch: server.fetch }),
    })

    expect(
      await handlers.listModels({ provider: 'gateway', keyRef: null, baseUrl: null }),
    ).toHaveLength(3)

    expect(server.requests[0]?.headers.authorization).toBeUndefined()

    await expect(
      handlers.listModels({ provider: 'openai-compatible', baseUrl: null, keyRef: null }),
    ).rejects.toThrow('Choose an API key to list models')
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('prompt and sample errors use the pipeline redaction before IPC replies', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-test-errors-'))
  const secret = 'private-test-key-1234'
  const server = await providerServer('openai-compatible', { error: `Invalid key ${secret}` })

  try {
    const { handlers } = await keyTestEnvironment(directory)

    const key = await handlers.addKey({
      name: 'Key',
      key: secret,
      provider: 'openai-compatible',
      baseUrl: server.url,
    })

    const config = {
      provider: 'openai-compatible',
      baseUrl: server.url,
      keyRef: key.ref,
      model: 'model',
    } as const

    await handlers.saveModelConfig({ role: 'transcription', config })
    await handlers.saveModelConfig({ role: 'cleanup', config })

    expect(
      await handleAppRequest(handlers, 'testCleanup', { text: 'hello', prompt: 'Clean.' }),
    ).toEqual({ ok: false, error: 'HTTP 400: Invalid key ••••' })

    expect(
      await handleAppRequest(handlers, 'transcribeSample', { audio: new Uint8Array([1]) }),
    ).toEqual({ ok: false, error: 'HTTP 400: Invalid key ••••' })

    expect(await handlers.listUsage(undefined)).toEqual([])
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('undo with a name collision fails without overwriting another key and can be retried', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-undo-name-'))

  try {
    const { handlers } = await keyTestEnvironment(directory)

    const first = await handlers.addKey({
      name: 'Shared name',
      key: 'first-key-1234',
      provider: 'gateway',
      baseUrl: null,
    })

    await handlers.deleteKey({ ref: first.ref, replacement: null })

    const second = await handlers.addKey({
      name: 'SHARED NAME',
      key: 'second-key-5678',
      provider: 'gateway',
      baseUrl: null,
    })

    await expect(handlers.restoreKey({ ref: first.ref })).rejects.toThrow(
      'Another key has this name',
    )

    expect((await handlers.getSettings(undefined)).keys.map(({ ref }) => ref)).toEqual([second.ref])
    await handlers.renameKey({ ref: second.ref, name: 'Other name' })

    expect((await handlers.restoreKey({ ref: first.ref })).keys.map(({ ref }) => ref)).toEqual([
      second.ref,
      first.ref,
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('pill preferences round trip through IPC and dragged positions appear as custom', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-pill-settings-'))

  try {
    const { settings, handlers } = await keyTestEnvironment(directory)

    expect(await handlers.getSettings(undefined)).toMatchObject({
      pillPosition: 'center',
      hideIdlePill: false,
    })

    for (const pillPosition of ['notch', 'left', 'center', 'right']) {
      expect(await handleAppRequest(handlers, 'savePillPosition', { pillPosition })).toMatchObject({
        ok: true,
        value: { pillPosition, hideIdlePill: false },
      })

      expect((await createSettingsStore(directory)).get().pillPosition).toBe(pillPosition)
    }

    expect(
      await handleAppRequest(handlers, 'saveHideIdlePill', { hideIdlePill: true }),
    ).toMatchObject({
      ok: true,
      value: { pillPosition: 'right', hideIdlePill: true },
    })

    await settings.update({ pillPosition: { x: 120, y: 500 } })

    expect(await handlers.getSettings(undefined)).toMatchObject({
      pillPosition: 'custom',
      hideIdlePill: true,
    })

    expect((await createSettingsStore(directory)).get()).toMatchObject({
      pillPosition: { x: 120, y: 500 },
      hideIdlePill: true,
    })

    for (const notchLayout of ['wide', 'corner']) {
      expect(await handleAppRequest(handlers, 'saveNotchLayout', { notchLayout })).toMatchObject({
        ok: true,
        value: { notchLayout },
      })

      expect((await createSettingsStore(directory)).get().notchLayout).toBe(notchLayout)
    }

    expect(
      await handleAppRequest(handlers, 'saveNotchLayout', { notchLayout: 'custom' }),
    ).toMatchObject({ ok: false })

    for (const pillPosition of ['custom', 'top', null, { x: 1, y: 2 }]) {
      expect(await handleAppRequest(handlers, 'savePillPosition', { pillPosition })).toMatchObject({
        ok: false,
      })
    }

    expect(
      await handleAppRequest(handlers, 'savePillPosition', { pillPosition: 'left', extra: true }),
    ).toMatchObject({ ok: false })

    expect(
      await handleAppRequest(handlers, 'saveHideIdlePill', { hideIdlePill: 'false' }),
    ).toMatchObject({ ok: false })

    expect(
      await handleAppRequest(handlers, 'saveHideIdlePill', { hideIdlePill: false, extra: true }),
    ).toMatchObject({ ok: false })

    expect(settings.get()).toMatchObject({ pillPosition: { x: 120, y: 500 }, hideIdlePill: true })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('About links open only their registered destination and reject unknown ids and URLs', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-about-links-'))

  try {
    const openExternal = vi.fn(async () => {})
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })

    const handlers = createAppHandlers({
      platform: { accessibility: () => 'granted', requestAccessibility() {} },
      hotkeys: { suspend() {} },
      settings,
      secrets,
      providers,
      openExternal,
    })

    for (const [link, url] of Object.entries(aboutLinks)) {
      expect(await handleAppRequest(handlers, 'openLink', { link })).toEqual({
        ok: true,
        value: undefined,
      })

      expect(openExternal).toHaveBeenLastCalledWith(url)
    }

    openExternal.mockClear()

    for (const input of [
      { link: 'unknown' },
      { link: 'https://example.com' },
      { link: 'source', url: 'https://example.com' },
    ]) {
      expect(await handleAppRequest(handlers, 'openLink', input)).toMatchObject({ ok: false })
    }

    expect(openExternal).not.toHaveBeenCalled()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

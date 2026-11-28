import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { requests, requestNames } from '../shared/app-ipc'
import type { Request, RequestInput } from '../shared/app-ipc'
import { createAppHandlers, handleAppRequest } from './app-handlers'
import { createDictation } from './dictation/dictation'
import { createPipeline } from './pipeline'
import { providers } from './providers'
import { providerServer } from './providers/test-server'
import { createSecretStore } from './secrets/store'
import { testCipher } from './secrets/test-cipher'
import { createSettingsStore } from './storage/settings'

test('no IPC channel returns a stored key', async () => {
  const key = 'private-ipc-key-9876'
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))
  const server = await providerServer('openai-compatible', { error: `Provider rejected ${key}` })
  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })
    const ref = await secrets.add(key)
    const handlers = createAppHandlers({ settings, secrets, providers })
    const config = { provider: 'openai-compatible', baseUrl: server.url, keyRef: ref, model: 'whisper-1' } as const
    await settings.update({ models: { transcription: config, cleanup: config } })
    const inputs = {
      getSettings: undefined,
      addKey: { key },
      saveModelConfig: { role: 'transcription', config },
      listModels: { provider: 'openai-compatible', baseUrl: server.url, keyRef: ref },
    } satisfies { [K in Request]: RequestInput<K> }
    const replies: unknown[] = []
    async function checkRequest<K extends Request>(name: K): Promise<void> {
      const input = requests[name].input.parse(inputs[name]) as RequestInput<K>
      const direct = await handlers[name](input).then(value => ({ ok: true, value }), (error: unknown) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }))
      replies.push(direct, await handleAppRequest(handlers, name, input))
    }
    for (const name of requestNames) await checkRequest(name)
    const serialized = JSON.stringify(replies)
    expect(serialized).not.toContain(key)
    expect(serialized).toContain('9876')
    expect(serialized).toContain('••••')
    expect(replies.at(-1)).toMatchObject({ ok: false })
    const dictation = createDictation({ ...createPipeline({ settings, secrets, readFile: async () => new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), providers }), deliver: async () => {} })
    const broadcasts: unknown[] = []
    dictation.subscribe(state => { broadcasts.push(structuredClone(state.sessions)) })
    dictation.start()
    dictation.stop('failed.webm')
    await vi.waitFor(() => expect(dictation.getState().sessions[0]).toMatchObject({ state: 'failed', error: 'Provider rejected ••••', audioPath: 'failed.webm' }))
    expect(JSON.stringify(broadcasts)).not.toContain(key)
    expect(JSON.stringify(broadcasts)).toContain('••••')
  } finally {
    await server.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('saving either role retains shared keys until neither role uses them', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))
  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })
    const ref = await secrets.add('shared-key-1234')
    const handlers = createAppHandlers({ settings, secrets, providers })
    const config = { provider: 'gateway', baseUrl: null, keyRef: ref, model: 'model' } as const
    await handlers.saveModelConfig({ role: 'transcription', config })
    await handlers.saveModelConfig({ role: 'cleanup', config })
    await handlers.saveModelConfig({ role: 'transcription', config: null })
    expect(await secrets.list()).toEqual([{ ref, lastFour: '1234' }])
    await handlers.saveModelConfig({ role: 'cleanup', config: null })
    expect(await secrets.list()).toEqual([])
    await expect(handlers.saveModelConfig({ role: 'cleanup', config })).rejects.toThrow('Stored key is missing')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('app requests validate inputs and outputs before replying', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'openyap-ipc-'))
  try {
    const settings = await createSettingsStore(directory)
    const secrets = createSecretStore({ directory, cipher: testCipher() })
    const handlers = createAppHandlers({ settings, secrets, providers })
    expect(await handleAppRequest(handlers, 'addKey', { key: 'test-key', extra: true })).toMatchObject({ ok: false })
    expect(await secrets.list()).toEqual([])
    expect(await handleAppRequest({ ...handlers, getSettings: async () => ({ ...await handlers.getSettings(undefined), extra: true }) }, 'getSettings', undefined)).toMatchObject({ ok: false })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

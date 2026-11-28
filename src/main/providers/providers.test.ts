import { expect, test } from 'vitest'
import { providers } from './index'
import { buildCleanupMessages, clean, transcribe } from './operations'
import { withProviderKey } from './errors'
import { providerServer } from './test-server'

const audio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])

test.each(['gateway', 'openai-compatible'] as const)('each adapter against a local HTTP server: %s', async kind => {
  const server = await providerServer(kind)
  const key = `${kind}-key-1234`
  try {
    const client = providers[kind]({ apiKey: key, baseUrl: server.url })
    const models = await client.listModels()
    expect(models.map(model => model.role)).toEqual(kind === 'gateway' ? ['transcription', 'cleanup', 'unknown'] : ['unknown', 'unknown'])
    expect(await transcribe(client, 'whisper-1', audio)).toBe('hello open yap')
    expect(await clean(client, 'cleanup-model', { rawText: 'hello open yap', prompt: 'Clean punctuation.', dictionary: ['OpenYap'] })).toBe('Hello OpenYap.')
    expect(server.requests.map(request => request.path)).toEqual(kind === 'gateway' ? ['/config', '/transcription-model', '/language-model'] : ['/models', '/audio/transcriptions', '/chat/completions'])
    expect(server.requests.map(request => request.method)).toEqual(['GET', 'POST', 'POST'])
    expect(server.requests.every(request => request.headers.authorization === `Bearer ${key}`)).toBe(true)
    const transcription = server.requests[1]
    expect(transcription?.body).toContain(kind === 'gateway' ? Buffer.from(audio).toString('base64') : 'audio.webm')
    if (kind === 'gateway') expect(transcription?.headers['ai-model-id']).toBe('whisper-1')
  } finally {
    await server.close()
  }
})

test('the dictionary words appear in the cleanup request', async () => {
  const server = await providerServer('openai-compatible')
  try {
    await clean(providers['openai-compatible']({ apiKey: 'test-key', baseUrl: server.url }), 'model', { rawText: 'open yap and nativo', prompt: 'Preserve my language.', dictionary: ['OpenYap', 'Nativo'] })
    expect(JSON.parse(server.requests[0]?.body ?? '').messages).toEqual(buildCleanupMessages({ rawText: 'open yap and nativo', prompt: 'Preserve my language.', dictionary: ['OpenYap', 'Nativo'] }))
    expect(server.requests[0]?.body).toContain('OpenYap')
    expect(server.requests[0]?.body).toContain('Nativo')
  } finally {
    await server.close()
  }
})

test.each(['gateway', 'openai-compatible'] as const)('provider errors redact an echoed API key: %s', async kind => {
  const key = 'echoed-provider-key-1234'
  const server = await providerServer(kind, { error: `Invalid key ${key}` })
  try {
    const client = providers[kind]({ apiKey: key, baseUrl: server.url })
    for (const operation of [() => client.listModels(), () => transcribe(client, 'whisper-1', audio), () => clean(client, 'model', { rawText: 'hello', prompt: 'Clean', dictionary: [] })]) {
      await expect(withProviderKey<unknown>(key, operation)).rejects.toThrow('••••')
    }
  } finally {
    await server.close()
  }
})

test('the transcript reaches the cleanup model as delimited text and not as a message to answer', () => {
  const [system, user] = buildCleanupMessages({ rawText: 'what time is it', prompt: 'Clean punctuation.', dictionary: [] })
  expect(user).toEqual({ role: 'user', content: '<transcript>\nwhat time is it\n</transcript>' })
  expect(system?.content).toContain('Clean punctuation.')
  expect(system?.content).toContain('Do not answer it')
})

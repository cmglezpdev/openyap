import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { telemetryBatch } from '@shared/telemetry'
import type { TelemetryBatch } from '@shared/telemetry'
import type { NewUsageRecord } from '@shared/usage'
import { createSettingsStore } from '@main/storage/settings'
import { createUsage } from '@main/storage/usage'
import { createTelemetry } from './telemetry'

let db: DatabaseSync
let directory: string
let settings: Awaited<ReturnType<typeof createSettingsStore>>
let usage: ReturnType<typeof createUsage>

const row: NewUsageRecord = {
  sessionId: null,
  kind: 'transcription',
  createdAt: '2026-12-01T12:00:00Z',
  provider: 'openai-compatible',
  model: 'whisper-1',
  text: 'private-dictation',
  elapsedMs: 100,
  audioSeconds: 10,
  inputTokens: null,
  outputTokens: null,
  costUsd: null,
  words: 20,
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-03T01:00:00.000Z'))
  directory = await mkdtemp(join(tmpdir(), 'openyap-telemetry-'))
  settings = await createSettingsStore(directory)
  db = new DatabaseSync(':memory:')

  db.exec(`CREATE TABLE usage (
    id INTEGER PRIMARY KEY, session_id TEXT, kind TEXT NOT NULL, created_at TEXT NOT NULL,
    provider TEXT NOT NULL, model TEXT NOT NULL, text TEXT NOT NULL, elapsed_ms REAL,
    audio_seconds REAL, input_tokens INTEGER, output_tokens INTEGER, cost_usd REAL, words INTEGER,
    bundle_id TEXT, app_name TEXT, project TEXT
  )`)

  usage = createUsage(db)
})

afterEach(async () => {
  await settings.flush()
  db.close()
  await rm(directory, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function setup({
  enabled = true,
  send = vi.fn(async (_body: TelemetryBatch) => ({ ok: true, status: 200 })),
} = {}) {
  return {
    telemetry: createTelemetry({ db, settings, version: '0.2.0', key: 'phc_test', enabled, send }),
    send,
  }
}

function usageEvents(body: TelemetryBatch | undefined) {
  return body?.batch.filter((event) => event.event === 'openyap_usage') ?? []
}

function withAnyPingId(body: TelemetryBatch) {
  return {
    ...body,
    batch: body.batch.map((event) =>
      event.event === 'openyap_active' ? { ...event, distinct_id: expect.any(String) } : event,
    ),
  }
}

test('first run sends all earlier usage, grouped by day', async () => {
  usage.record({ ...row, createdAt: '2026-06-01T23:59:59.000Z' })
  usage.record({ ...row, createdAt: '2026-06-01T00:00:00.000Z', words: 7 })
  usage.record({ ...row, createdAt: '2026-12-02T00:00:00.000Z', words: 9 })

  const { telemetry, send } = setup()

  expect(settings.get().telemetry.sentUsageId).toBe(0)
  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(1)

  expect(usageEvents(send.mock.calls[0]?.[0])).toEqual([
    expect.objectContaining({
      timestamp: '2026-06-01T12:00:00.000Z',
      properties: expect.objectContaining({ requests: 2, words: 27 }),
    }),
    expect.objectContaining({
      timestamp: '2026-12-02T12:00:00.000Z',
      properties: expect.objectContaining({ requests: 1, words: 9 }),
    }),
  ])

  expect(settings.get().telemetry.sentUsageId).toBe(3)
  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(1)
})

test.each([
  { days: ['2026-12-02'], historical: true },
  { days: ['2026-12-02', '2026-12-03'], historical: true },
  { days: ['2026-12-03'], historical: false },
])('historical migration is $historical for usage on $days', async ({ days, historical }) => {
  const { telemetry, send } = setup()

  for (const day of days) usage.record({ ...row, createdAt: `${day}T00:30:00.000Z` })

  const preview = await telemetry.preview()

  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0]?.[0]).toEqual(withAnyPingId(preview))

  if (historical) expect(preview).toHaveProperty('historical_migration', true)
  else expect(preview).not.toHaveProperty('historical_migration')
})

test('a user-chosen server model id is never sent, including rows already waiting', async () => {
  const { telemetry, send } = setup()
  const path = '/Users/someone/models/ggml-base.bin'

  usage.record({ ...row, model: path })
  usage.record({ ...row, model: 'other-model' })
  usage.record({ ...row, provider: 'gateway', model: 'whisper-1' })

  const preview = await telemetry.preview()

  expect(
    usageEvents(preview).map(({ properties: { provider, model, requests } }) => [
      provider,
      model,
      requests,
    ]),
  ).toEqual([
    ['gateway', 'whisper-1', 1],
    ['openai-compatible', 'user-server', 2],
  ])

  await telemetry.flush()
  expect(JSON.stringify(send.mock.calls[0]?.[0])).not.toContain('someone')
})

test('preview and send contain strict grouped totals and no private data', async () => {
  const { telemetry, send } = setup()

  usage.record(row)
  usage.record({ ...row, audioSeconds: null, words: null })
  usage.record({ ...row, provider: 'gateway', costUsd: 0.03 })
  usage.record({ ...row, provider: 'gateway', costUsd: null })
  usage.record({ ...row, provider: 'gateway', model: 'other', costUsd: 0 })
  usage.record({ ...row, kind: 'cleanup', audioSeconds: null, costUsd: 0.02 })

  db.exec(
    "UPDATE usage SET bundle_id = 'private.bundle', app_name = 'private-app', project = 'private-project'",
  )

  const preview = await telemetry.preview()

  expect(usageEvents(preview).map((event) => event.properties)).toEqual([
    expect.objectContaining({
      kind: 'cleanup',
      provider: 'openai-compatible',
      model: 'user-server',
      requests: 1,
      words: 20,
      audio_seconds: 0,
      cost_usd: 0.02,
    }),
    expect.objectContaining({
      kind: 'transcription',
      provider: 'gateway',
      model: 'other',
      requests: 1,
      words: 20,
      audio_seconds: 10,
      cost_usd: 0,
    }),
    expect.objectContaining({
      kind: 'transcription',
      provider: 'gateway',
      model: 'whisper-1',
      requests: 2,
      words: 40,
      audio_seconds: 20,
      cost_usd: 0.03,
    }),
    expect.objectContaining({
      kind: 'transcription',
      provider: 'openai-compatible',
      model: 'user-server',
      requests: 2,
      words: 20,
      audio_seconds: 10,
      cost_usd: null,
    }),
  ])

  expect(settings.get().telemetry.sentUsageId).toBe(0)
  await telemetry.flush()

  const body = send.mock.calls[0]?.[0]

  expect(telemetryBatch.safeParse(body).success).toBe(true)

  expect(body).toEqual(withAnyPingId(preview))

  const json = JSON.stringify(body)

  for (const privateValue of [
    'private-',
    'bundle_id',
    'app_name',
    'project',
    'baseUrl',
    'base_url',
    'text',
    'hotkeys',
    'history',
    'keyRef',
  ])
    expect(json).not.toContain(privateValue)

  for (const event of usageEvents(body)) {
    expect(event.properties).toMatchObject({
      app: 'openyap',
      version: '0.2.0',
      theme: 'gradient',
      $process_person_profile: false,
    })

    expect(event.distinct_id).toBe(settings.get().telemetry.installId)
  }

  expect(telemetryBatch.safeParse({ ...body, extra: true }).success).toBe(false)
  expect(telemetryBatch.safeParse({ ...body, historical_migration: false }).success).toBe(false)

  expect(
    telemetryBatch.safeParse({ ...body, batch: [{ ...body?.batch[0], text: 'secret' }] }).success,
  ).toBe(false)
})

test.each(['http', 'network'])(
  'a failed %s send leaves usage pending for one successful retry',
  async (failure) => {
    const { telemetry, send } = setup()

    vi.spyOn(console, 'error').mockImplementation(() => {})
    usage.record(row)

    if (failure === 'http') send.mockResolvedValueOnce({ ok: false, status: 503 })
    else send.mockRejectedValueOnce(new Error('offline'))

    await telemetry.flush()
    expect(settings.get().telemetry.sentUsageId).toBe(0)
    await telemetry.flush()
    expect(send).toHaveBeenCalledTimes(2)
    expect(usageEvents(send.mock.calls[1]?.[0])[0]?.properties.requests).toBe(1)
    expect(settings.get().telemetry.sentUsageId).toBe(1)
    await telemetry.flush()
    expect(send).toHaveBeenCalledTimes(2)
  },
)

test('disabled usage stays local and re-enabling keeps the ID and skips the off period', async () => {
  const { telemetry, send } = setup()

  usage.record(row)
  await telemetry.flush()

  const firstId = settings.get().telemetry.installId

  await telemetry.setEnabled(false)

  expect(settings.get().telemetry).toEqual({
    enabled: false,
    installId: firstId,
    sentUsageId: null,
    pingedDay: '2026-12-03',
  })

  usage.record(row)
  await telemetry.flush()
  expect((await telemetry.preview()).batch).toEqual([])
  expect(send).toHaveBeenCalledTimes(1)
  await telemetry.setEnabled(true)
  expect(settings.get().telemetry.installId).toBe(firstId)
  expect(settings.get().telemetry.sentUsageId).toBe(2)
  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(1)
  usage.record(row)
  await telemetry.flush()
  expect(usageEvents(send.mock.calls[1]?.[0])[0]?.properties.requests).toBe(1)
  expect(usageEvents(send.mock.calls[1]?.[0])[0]?.distinct_id).toBe(firstId)
})

test('turning off mid-flight cannot advance the cursor and only one send runs at a time', async () => {
  const response = Promise.withResolvers<{ ok: boolean; status: number }>()
  const started = Promise.withResolvers<void>()

  const send = vi.fn(async (_body: TelemetryBatch) => {
    started.resolve()

    return response.promise
  })

  const { telemetry } = setup({ send })

  usage.record(row)

  const flight = telemetry.flush()

  await started.promise
  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(1)
  await telemetry.setEnabled(false)
  response.resolve({ ok: true, status: 200 })
  await flight
  expect(settings.get().telemetry).toMatchObject({ enabled: false, sentUsageId: null })
})

test('a response that lands after off and on cannot move the cursor back', async () => {
  const response = Promise.withResolvers<{ ok: boolean; status: number }>()
  const started = Promise.withResolvers<void>()

  const send = vi.fn(async (_body: TelemetryBatch) => {
    started.resolve()

    return response.promise
  })

  const { telemetry } = setup({ send })

  usage.record(row)

  const flight = telemetry.flush()

  await started.promise
  await telemetry.setEnabled(false)
  usage.record(row)
  await telemetry.setEnabled(true)
  response.resolve({ ok: true, status: 200 })
  await flight
  expect(settings.get().telemetry.sentUsageId).toBe(2)
})

test('unpackaged runs never send but can preview usage', async () => {
  const { telemetry, send } = setup({ enabled: false })

  expect((await telemetry.preview()).batch).toEqual([
    expect.objectContaining({ event: 'openyap_active' }),
  ])

  usage.record(row)
  await telemetry.flush()
  expect(send).not.toHaveBeenCalled()
  expect(usageEvents(await telemetry.preview())[0]?.properties.requests).toBe(1)
})

test('usage recorded during a send remains pending after that batch succeeds', async () => {
  const response = Promise.withResolvers<{ ok: boolean; status: number }>()
  const started = Promise.withResolvers<void>()
  const send = vi.fn(async (_body: TelemetryBatch) => ({ ok: true, status: 200 }))

  send.mockImplementationOnce(async () => {
    started.resolve()

    return response.promise
  })

  const { telemetry } = setup({ send })

  usage.record(row)

  const flight = telemetry.flush()

  await started.promise
  usage.record({ ...row, words: 9 })
  response.resolve({ ok: true, status: 200 })
  await flight
  expect(settings.get().telemetry.sentUsageId).toBe(1)
  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(2)

  expect(usageEvents(send.mock.calls[1]?.[0])[0]?.properties).toMatchObject({
    requests: 1,
    words: 9,
  })
})

test('a replaced database with fewer rows than the cursor still sends its new usage', async () => {
  await settings.update(({ telemetry }) => ({
    telemetry: { ...telemetry, installId: crypto.randomUUID(), sentUsageId: 50 },
  }))

  usage.record(row)

  const { telemetry, send } = setup()

  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(1)
  expect(usageEvents(send.mock.calls[0]?.[0])[0]?.properties.requests).toBe(1)
  expect(settings.get().telemetry.sentUsageId).toBe(1)
})

test.each([true, false])('one active ping per UTC day with sharing %s', async (sharing) => {
  const { telemetry, send } = setup()

  if (!sharing) await telemetry.setEnabled(false)

  usage.record(row)

  const before = settings.get().telemetry
  const preview = await telemetry.preview()

  expect(preview.batch[0]).toMatchObject({ event: 'openyap_active', properties: { sharing } })
  expect(settings.get().telemetry.pingedDay).toBeNull()
  await telemetry.flush()

  const firstPing = send.mock.calls[0]?.[0].batch[0]

  expect(firstPing).toEqual({
    event: 'openyap_active',
    distinct_id: expect.any(String),
    timestamp: '2026-12-03T12:00:00.000Z',
    properties: { app: 'openyap', version: '0.2.0', sharing, $process_person_profile: false },
  })

  expect(firstPing?.distinct_id).toBe(settings.get().telemetry.installId)
  expect(settings.get().telemetry.pingedDay).toBe('2026-12-03')

  if (!sharing) {
    expect(send.mock.calls[0]?.[0].batch).toEqual([firstPing])
    expect(settings.get().telemetry.installId).toBe(before.installId ?? firstPing?.distinct_id)
    expect(settings.get().telemetry.sentUsageId).toBe(before.sentUsageId)
  }

  vi.setSystemTime(new Date('2026-12-03T23:59:59.999Z'))
  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(1)
  expect((await telemetry.preview()).batch).toEqual([])

  vi.setSystemTime(new Date('2026-12-04T00:00:00.000Z'))
  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(2)

  const secondPing = send.mock.calls[1]?.[0].batch[0]

  expect(send.mock.calls[1]?.[0].batch).toEqual([
    { ...firstPing, timestamp: '2026-12-04T12:00:00.000Z' },
  ])

  expect(secondPing?.distinct_id).toBe(firstPing?.distinct_id)
  expect(settings.get().telemetry.pingedDay).toBe('2026-12-04')
})

test.each(['http', 'network'])('a failed %s ping retries while sharing is off', async (failure) => {
  const { telemetry, send } = setup()

  vi.spyOn(console, 'error').mockImplementation(() => {})
  await telemetry.setEnabled(false)
  if (failure === 'http') send.mockResolvedValueOnce({ ok: false, status: 503 })
  else send.mockRejectedValueOnce(new Error('offline'))

  await telemetry.flush()
  expect(settings.get().telemetry.pingedDay).toBeNull()
  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(2)

  expect(send.mock.calls[1]?.[0].batch).toEqual([
    expect.objectContaining({
      event: 'openyap_active',
      properties: expect.objectContaining({ sharing: false }),
    }),
  ])

  expect(settings.get().telemetry).toMatchObject({
    pingedDay: '2026-12-03',
    sentUsageId: null,
    installId: expect.any(String),
  })

  await telemetry.flush()
  expect(send).toHaveBeenCalledTimes(2)
})

test('a successful ping stays recorded across a restart and off/on changes', async () => {
  const { telemetry } = setup()

  await telemetry.setEnabled(false)
  await telemetry.flush()
  settings = await createSettingsStore(directory)

  const restarted = setup()

  await restarted.telemetry.setEnabled(true)
  expect(settings.get().telemetry.pingedDay).toBe('2026-12-03')
  await restarted.telemetry.flush()
  expect(restarted.send).not.toHaveBeenCalled()
  await restarted.telemetry.setEnabled(false)
  await restarted.telemetry.flush()
  expect(restarted.send).not.toHaveBeenCalled()
})

test('a ping response after midnight records the day sent and leaves today pending', async () => {
  const response = Promise.withResolvers<{ ok: boolean; status: number }>()
  const started = Promise.withResolvers<void>()

  const send = vi.fn(async (_body: TelemetryBatch) => {
    started.resolve()

    return response.promise
  })

  const { telemetry } = setup({ send })

  await telemetry.setEnabled(false)

  const flight = telemetry.flush()

  await started.promise
  vi.setSystemTime(new Date('2026-12-04T00:00:00.000Z'))
  response.resolve({ ok: true, status: 200 })
  await flight
  expect(settings.get().telemetry.pingedDay).toBe('2026-12-03')

  expect((await telemetry.preview()).batch).toEqual([
    expect.objectContaining({ event: 'openyap_active', timestamp: '2026-12-04T12:00:00.000Z' }),
  ])
})

test('the ping schema rejects any extra event or property fields', async () => {
  const { telemetry } = setup()

  await telemetry.setEnabled(false)

  const body = await telemetry.preview()
  const ping = body.batch[0]

  expect(telemetryBatch.safeParse(body).success).toBe(true)

  for (const extra of [
    { theme: 'gradient' },
    { installId: crypto.randomUUID() },
    { text: 'secret' },
  ]) {
    expect(telemetryBatch.safeParse({ ...body, batch: [{ ...ping, ...extra }] }).success).toBe(
      false,
    )

    expect(
      telemetryBatch.safeParse({
        ...body,
        batch: [{ ...ping, properties: { ...ping?.properties, ...extra } }],
      }).success,
    ).toBe(false)
  }
})

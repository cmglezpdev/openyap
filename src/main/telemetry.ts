import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { telemetryBatch, telemetryEvent } from '@shared/telemetry'
import type { TelemetryBatch } from '@shared/telemetry'
import type { SettingsStore } from './storage/settings'

const POSTHOG_KEY = 'phc_YztSLms5xPtTY0IrAEncqKOHMm69SB4R50vDVcySyK6'

const usageGroup = telemetryEvent.shape.properties
  .pick({
    kind: true,
    provider: true,
    model: true,
    requests: true,
    words: true,
    audio_seconds: true,
    cost_usd: true,
  })
  .extend({ maxId: z.number().int().positive() })

export type Telemetry = ReturnType<typeof createTelemetry>

export function createTelemetry({
  db,
  settings,
  version,
  enabled,
  send = (body) =>
    fetch('https://us.i.posthog.com/batch/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    }),
}: {
  db: DatabaseSync
  settings: Pick<SettingsStore, 'get' | 'update'>
  version: string
  enabled: boolean
  send?: (body: TelemetryBatch) => Promise<Pick<Response, 'ok' | 'status'>>
}) {
  let sending = false

  function maxUsageId(): number {
    return z
      .object({ id: z.number().int().nonnegative() })
      .parse(db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM usage').get()).id
  }

  async function initialize(): Promise<void> {
    const { telemetry } = settings.get()

    if (!telemetry.enabled || telemetry.sentUsageId !== null) return

    await settings.update(({ telemetry }) =>
      telemetry.enabled && telemetry.sentUsageId === null
        ? { telemetry: { ...telemetry, sentUsageId: maxUsageId() } }
        : {},
    )
  }

  async function setEnabled(value: boolean): Promise<void> {
    await settings.update(({ telemetry }) => {
      if (telemetry.enabled === value) return {}

      return {
        telemetry: value
          ? { enabled: true, installId: crypto.randomUUID(), sentUsageId: maxUsageId() }
          : { enabled: false, installId: null, sentUsageId: null },
      }
    })
  }

  async function pending() {
    await initialize()

    if (!settings.get().telemetry.enabled) return null
    if (settings.get().telemetry.installId === null)
      await settings.update(({ telemetry }) =>
        telemetry.enabled && telemetry.installId === null
          ? { telemetry: { ...telemetry, installId: crypto.randomUUID() } }
          : {},
      )

    const { telemetry, theme } = settings.get()

    if (!telemetry.enabled || telemetry.installId === null || telemetry.sentUsageId === null)
      return null

    const groups = z.array(usageGroup).parse(
      db
        .prepare(
          `SELECT kind, provider, model, COUNT(*) AS requests,
        COALESCE(SUM(words), 0) AS words, COALESCE(SUM(audio_seconds), 0) AS audio_seconds,
        SUM(cost_usd) AS cost_usd, MAX(id) AS maxId
        FROM usage WHERE id > ? GROUP BY kind, provider, model`,
        )
        .all(telemetry.sentUsageId),
    )

    const timestamp = new Date().toISOString()
    const installId = telemetry.installId

    const body = telemetryBatch.parse({
      api_key: POSTHOG_KEY,
      batch: groups.map(({ maxId: _maxId, ...group }) => ({
        event: 'openyap_usage',
        distinct_id: installId,
        timestamp,
        properties: { app: 'openyap', version, theme, ...group, $process_person_profile: false },
      })),
    })

    return {
      body,
      installId,
      maxId: Math.max(telemetry.sentUsageId, ...groups.map((group) => group.maxId)),
    }
  }

  return {
    initialize,
    setEnabled,
    async preview(): Promise<TelemetryBatch | null> {
      return (await pending())?.body ?? null
    },
    async flush(): Promise<void> {
      if (!enabled || sending) return

      sending = true

      try {
        if (settings.get().telemetry.sentUsageId === null) {
          await initialize()

          return
        }

        const batch = await pending()

        if (!batch || batch.body.batch.length === 0) return

        const response = await send(batch.body)

        if (!response.ok) throw new Error(`PostHog returned ${response.status}`)

        await settings.update(({ telemetry }) =>
          telemetry.enabled && telemetry.installId === batch.installId
            ? { telemetry: { ...telemetry, sentUsageId: batch.maxId } }
            : {},
        )
      } catch (error) {
        console.error('Sending anonymous usage failed', error)
      } finally {
        sending = false
      }
    },
  }
}

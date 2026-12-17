import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { providerInfo, providerKinds } from '@shared/providers'
import {
  telemetryBatch,
  telemetryEvent,
  telemetryPing,
  userServerModelLabel,
} from '@shared/telemetry'
import type { TelemetryBatch } from '@shared/telemetry'
import type { SettingsStore } from '@main/storage/settings'
import { telemetryErrors } from './errors'
import { log } from '@main/app/log'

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
  .extend({ day: z.iso.date(), maxId: z.number().int().positive() })

// A server the user runs or types a URL for can name its models after a file path.
const userServerProviders = providerKinds.filter((kind) => providerInfo[kind].url === 'custom')

const modelColumn = `CASE WHEN provider IN (${userServerProviders.map((kind) => `'${kind}'`).join(', ')}) THEN '${userServerModelLabel}' ELSE model END`

export type Telemetry = ReturnType<typeof createTelemetry>

export function createTelemetry({
  db,
  settings,
  version,
  key,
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
  key: string
  enabled: boolean
  send?: (body: TelemetryBatch) => Promise<Pick<Response, 'ok' | 'status'>>
}) {
  let sending = false

  function maxUsageId(): number {
    return z
      .object({ id: z.number().int().nonnegative() })
      .parse(db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM usage').get()).id
  }

  // A recovered or in-memory database restarts usage ids, so a cursor past its last row would
  // hide every new row. This runs before any dictation can record usage.
  const cursorAhead = (): boolean => {
    const { sentUsageId } = settings.get().telemetry

    return sentUsageId !== null && sentUsageId > maxUsageId()
  }

  const cursorChecked = cursorAhead()
    ? settings
        .update(({ telemetry }) =>
          cursorAhead() ? { telemetry: { ...telemetry, sentUsageId: 0 } } : {},
        )
        .catch((error) => {
          log.error('Checking the anonymous usage cursor failed', error)
        })
    : Promise.resolve()

  async function setEnabled(value: boolean): Promise<void> {
    await settings.update(({ telemetry }) => {
      if (telemetry.enabled === value) return {}

      return {
        telemetry: value
          ? {
              ...telemetry,
              enabled: true,
              installId: telemetry.installId ?? crypto.randomUUID(),
              sentUsageId: maxUsageId(),
            }
          : { ...telemetry, enabled: false, sentUsageId: null },
      }
    })
  }

  async function pending() {
    await cursorChecked

    // The daily ping uses the install ID too, so active installs can be counted across days
    // whether or not sharing is on.
    if (settings.get().telemetry.installId === null)
      await settings.update(({ telemetry }) =>
        telemetry.installId === null
          ? { telemetry: { ...telemetry, installId: crypto.randomUUID() } }
          : {},
      )

    const { telemetry, theme } = settings.get()

    const installId = telemetry.installId

    if (installId === null) throw telemetryErrors.installIdMissing()

    const groups =
      telemetry.enabled && telemetry.sentUsageId !== null
        ? z.array(usageGroup).parse(
            db
              .prepare(
                `SELECT substr(created_at, 1, 10) AS day, kind, provider, ${modelColumn} AS model, COUNT(*) AS requests,
        COALESCE(SUM(words), 0) AS words, COALESCE(SUM(audio_seconds), 0) AS audio_seconds,
        SUM(cost_usd) AS cost_usd, MAX(id) AS maxId
        FROM usage WHERE id > ? GROUP BY substr(created_at, 1, 10), kind, provider, ${modelColumn}`,
              )
              .all(telemetry.sentUsageId),
          )
        : []

    const today = new Date().toISOString().slice(0, 10)
    const pingedDay = telemetry.pingedDay !== today ? today : null

    const ping =
      pingedDay === null
        ? []
        : [
            telemetryPing.parse({
              event: 'openyap_active',
              distinct_id: installId,
              timestamp: `${pingedDay}T12:00:00.000Z`,
              properties: {
                app: 'openyap',
                version,
                sharing: telemetry.enabled,
                $process_person_profile: false,
              },
            }),
          ]

    const body = telemetryBatch.parse({
      api_key: key,
      ...(groups.some(({ day }) => day < today) ? { historical_migration: true } : {}),
      batch: [
        ...ping,
        ...groups.map(({ day, maxId: _maxId, ...group }) => ({
          event: 'openyap_usage',
          distinct_id: installId,
          timestamp: `${day}T12:00:00.000Z`,
          properties: { app: 'openyap', version, theme, ...group, $process_person_profile: false },
        })),
      ],
    })

    return {
      body,
      pingedDay,
      maxId: groups.length ? Math.max(...groups.map((group) => group.maxId)) : null,
    }
  }

  return {
    setEnabled,
    async preview(): Promise<TelemetryBatch> {
      return (await pending()).body
    },
    async flush(): Promise<void> {
      if (!enabled || sending) return

      sending = true

      try {
        const batch = await pending()

        if (batch.body.batch.length === 0) return

        const response = await send(batch.body)

        if (!response.ok) throw telemetryErrors.rejected(response.status)

        await settings.update(({ telemetry }) => ({
          telemetry: {
            ...telemetry,
            ...(batch.pingedDay !== null ? { pingedDay: batch.pingedDay } : {}),
            ...(batch.maxId !== null && telemetry.enabled && telemetry.sentUsageId !== null
              ? { sentUsageId: Math.max(telemetry.sentUsageId, batch.maxId) }
              : {}),
          },
        }))
      } catch (error) {
        log.error('Sending anonymous usage failed', error)
      } finally {
        sending = false
      }
    },
  }
}

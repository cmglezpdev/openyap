import { z } from 'zod'
import { providerKind } from './providers'
import { modelRole } from './models'
import { theme } from './theme'

/** Sent in place of a model id that a user's own server chose. */
export const userServerModelLabel = 'user-server'

export const telemetryEvent = z
  .object({
    event: z.literal('openyap_usage'),
    distinct_id: z.uuid(),
    timestamp: z.iso.datetime(),
    properties: z
      .object({
        app: z.literal('openyap'),
        version: z.string(),
        theme,
        kind: modelRole,
        provider: providerKind,
        model: z.string(),
        requests: z.number().int().positive(),
        words: z.number().int().nonnegative(),
        audio_seconds: z.number().nonnegative(),
        cost_usd: z.number().nonnegative().nullable(),
        $process_person_profile: z.literal(false),
      })
      .strict(),
  })
  .strict()

export const telemetryPing = z
  .object({
    event: z.literal('openyap_active'),
    distinct_id: z.uuid(),
    timestamp: z.iso.datetime(),
    properties: z
      .object({
        app: z.literal('openyap'),
        version: z.string(),
        sharing: z.boolean(),
        $process_person_profile: z.literal(false),
      })
      .strict(),
  })
  .strict()

export const telemetryBatch = z
  .object({
    api_key: z.string(),
    historical_migration: z.literal(true).optional(),
    batch: z.array(z.discriminatedUnion('event', [telemetryPing, telemetryEvent])),
  })
  .strict()

export type TelemetryBatch = z.infer<typeof telemetryBatch>

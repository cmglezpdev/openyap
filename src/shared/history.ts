import { z } from 'zod'
import type { Session } from './session'

export const historyAction = z.enum(['retry', 'clean', 'transcribe'])
export type HistoryAction = z.infer<typeof historyAction>

export const dictatedApp = z.object({ bundleId: z.string(), appName: z.string() })
export type DictatedApp = z.infer<typeof dictatedApp>

/** A dictation in one of these states is over: it can be deleted, and its audio can expire. */
export const settledStates: readonly (Session['state'] | 'recovered')[] = [
  'delivered',
  'recovered',
  'failed',
  'cancelled',
]

export const audioRetentionPeriods = [1, 7, 10, 14, 30, 60, 90] as const

/** Days to keep a recording. Null keeps it forever. */
export const audioRetentionDays = z.literal(audioRetentionPeriods).nullable()
export type AudioRetentionDays = z.infer<typeof audioRetentionDays>

export const historyFilters = z
  .object({
    apps: z.array(dictatedApp.extend({ count: z.number().int().nonnegative() }).strict()),
    projects: z.array(
      z.object({ project: z.string(), count: z.number().int().nonnegative() }).strict(),
    ),
  })
  .strict()

export const historyQuery = z
  .object({
    limit: z.number().int().positive(),
    search: z.string(),
    apps: z.array(z.string()),
    projects: z.array(z.string()),
  })
  .strict()

export type HistoryQuery = z.infer<typeof historyQuery>

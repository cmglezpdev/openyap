import { z } from 'zod'

export const historyAction = z.enum(['retry', 'clean', 'transcribe'])
export type HistoryAction = z.infer<typeof historyAction>

export const dictatedApp = z.object({ bundleId: z.string(), appName: z.string() })
export type DictatedApp = z.infer<typeof dictatedApp>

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

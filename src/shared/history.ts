import { z } from 'zod'

export const historyAction = z.enum(['retry', 'paste', 'clean', 'transcribe'])
export type HistoryAction = z.infer<typeof historyAction>

export const dictatedApp = z.object({ bundleId: z.string(), appName: z.string() })
export type DictatedApp = z.infer<typeof dictatedApp>

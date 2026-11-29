import { z } from 'zod'

export const historyAction = z.enum(['retry', 'paste', 'clean', 'transcribe'])
export type HistoryAction = z.infer<typeof historyAction>

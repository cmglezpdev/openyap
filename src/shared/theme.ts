import { z } from 'zod'

export const theme = z.enum(['gradient', 'graphite', 'noise'])
export type Theme = z.infer<typeof theme>

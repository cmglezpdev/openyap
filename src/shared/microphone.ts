import { z } from 'zod'

const microphoneLimits = { nameLength: 500 } as const

export const microphone = z.string().min(1).max(microphoneLimits.nameLength).nullable()
export type Microphone = z.infer<typeof microphone>

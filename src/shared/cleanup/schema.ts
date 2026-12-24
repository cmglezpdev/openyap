import { z } from 'zod'
import { cleanupLimits } from './limits'

export const cleanupPrompt = z.string().trim().min(1).max(cleanupLimits.promptLength)

export const cleanupSample = z.string().trim().min(1).max(cleanupLimits.sampleLength)

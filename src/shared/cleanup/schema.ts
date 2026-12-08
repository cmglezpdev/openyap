import { z } from 'zod'
import { cleanupLimits } from './limits'

/** The prompt a user writes for the cleanup model. */
export const cleanupPrompt = z.string().trim().min(1).max(cleanupLimits.promptLength)

/** The text the test bench sends to the cleanup model. */
export const cleanupSample = z.string().trim().min(1).max(cleanupLimits.sampleLength)

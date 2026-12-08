import { z } from 'zod'

export const cleanupLimits = { promptLength: 20_000, sampleLength: 20_000 } as const

export const cleanupPrompt = z.string().trim().min(1).max(cleanupLimits.promptLength)

/** The text the test bench sends to the cleanup model. */
export const cleanupSample = z.string().trim().min(1).max(cleanupLimits.sampleLength)

export const defaultCleanupPrompt =
  'Clean up this dictated text. Fix punctuation, capitalization, and obvious transcription mistakes. Preserve the meaning and language. Return only the cleaned text.'

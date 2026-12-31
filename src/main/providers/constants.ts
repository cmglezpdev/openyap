export const providerTimeouts = {
  /** A transcription or a cleanup. */
  operationMs: 120_000,
  /** A model listing or a key check. */
  requestMs: 10_000,
} as const

export const providerLimits = {
  /** The last second of the year 9999. A catalog date after it is a mistake. */
  lastDateSeconds: 253_402_300_799,
  /** Characters of dictionary in a transcription. docs/adr/0001-dictionary-words-in-transcription.md says why. */
  vocabularyLength: 896,
} as const

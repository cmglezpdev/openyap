export const providerTimeouts = {
  /** A transcription or a cleanup. */
  operationMs: 120_000,
  /** A model listing or a key check. */
  requestMs: 10_000,
} as const

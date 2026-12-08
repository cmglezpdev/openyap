export const dictationErrors = {
  noSpeech: () => new Error('No speech detected'),
  emptyCleanup: () => new Error('Cleanup returned no text'),
  rejectedEvent: (type: string, reason: string) =>
    new Error(`Rejected internal event ${type}: ${reason}`),
}

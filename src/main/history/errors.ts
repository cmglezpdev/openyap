/** Every way a history action fails. The app window shows these messages as they are. */
export const historyErrors = {
  actionUnavailable: () => new Error('This action is not available for this dictation'),
  busy: () => new Error('This dictation is already being processed'),
  deletedWhileProcessing: () =>
    new Error('This dictation cannot be deleted while it is being processed'),
  notWaitingForDelete: () => new Error('This dictation is no longer waiting to be deleted'),
  recordingMissing: () => new Error('The recording is missing'),
  noText: () => new Error('This dictation has no text to copy'),
}

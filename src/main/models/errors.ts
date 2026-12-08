import type { ModelRole } from '@shared/models'

/** Every way a saved model fails outside its provider. The app window shows these messages as they are. */
export const modelErrors = {
  notConfigured: (role: ModelRole) =>
    new Error(
      role === 'transcription'
        ? 'Transcription model is not configured'
        : 'Cleanup model is not configured',
    ),
  recordingMissing: () => new Error('The recording is missing'),
  keyNeeded: () => new Error('Choose an API key to list models'),
  sameReplacement: () => new Error('Choose another key'),
  replacementMismatch: () => new Error('Replacement key does not match this provider'),
}

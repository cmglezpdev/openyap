import type { ModelInfo } from '@shared/providers'

/**
 * Speech models that refuse a finished recording. No catalog tells them apart, so add a new one here.
 * The names have no lab, because each provider writes the lab differently.
 */
const realtimeOnly = new Set([
  'flux-general-en',
  'flux-general-multi',
  'gemini-3.5-transcribe-live',
  'gemini-transcribe-live-1',
  'gpt-live-transcribe',
  'gpt-realtime-whisper',
  'mai-transcribe-2-streaming',
  'scribe-v2-realtime',
  'scribe-v3-live',
  'stt-3.7-realtime',
  'stt-3.7-realtime-agent',
  'universal-3.6-pro-realtime',
  'voxtral-mini-transcribe-realtime-3.1',
])

/** `tagged` is true when the catalog says that the model takes real-time audio. */
export function realtimeOf(id: string, tagged = false): ModelInfo['realtime'] {
  if (realtimeOnly.has(id.slice(id.lastIndexOf('/') + 1))) return 'only'

  return tagged ? 'also' : 'none'
}

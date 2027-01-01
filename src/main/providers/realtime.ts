import type { ModelInfo } from '@shared/providers'

// No catalog says which models refuse a finished recording, so add new ones here.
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

export function realtimeOf(id: string, tagged = false): ModelInfo['realtime'] {
  if (realtimeOnly.has(id.slice(id.lastIndexOf('/') + 1))) return 'only'

  return tagged ? 'also' : 'none'
}

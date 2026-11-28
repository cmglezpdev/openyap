import type { Session, SessionId } from './session'

type Indicator = {
  label: string
  status: string
  style: string
  kind: 'idle' | 'recording' | 'processing'
}
export const indicators: Record<Session['state'], Indicator> = {
  recording: { label: 'Recording', status: 'Recording', style: 'recording', kind: 'recording' },
  transcribing: { label: 'Transcribing', status: 'Transcribing…', style: 'processing', kind: 'processing' },
  cleaning: { label: 'Cleaning', status: 'Cleaning up…', style: 'processing', kind: 'processing' },
  ready: { label: 'Ready', status: 'Pasting…', style: 'ready', kind: 'processing' },
  delivering: { label: 'Delivering', status: 'Pasting…', style: 'ready', kind: 'processing' },
  delivered: { label: 'Delivered', status: '', style: '', kind: 'idle' },
  cancelled: { label: 'Cancelled', status: '', style: '', kind: 'idle' },
  failed: { label: 'Failed', status: '', style: '', kind: 'idle' },
}
export type Presentation =
  | { kind: 'idle' }
  | { kind: 'recording'; id: SessionId }
  | { kind: 'processing'; state: Session['state']; label: string }

export function presentationOf(sessions: readonly Session[]): Presentation {
  const active = sessions.filter(session => indicators[session.state].kind !== 'idle')
  const recording = active.find(session => indicators[session.state].kind === 'recording')
  if (recording) return { kind: 'recording', id: recording.id }
  const oldest = active.reduce<Session | undefined>((first, session) =>
    !first || session.seq < first.seq ? session : first, undefined)
  return oldest ? { kind: 'processing', state: oldest.state, label: indicators[oldest.state].status } : { kind: 'idle' }
}

export const capsuleSizes: Record<Presentation['kind'], { width: number; height: number }> = {
  idle: { width: 144, height: 56 },
  recording: { width: 208, height: 64 },
  processing: { width: 230, height: 56 },
}
export function pillWindowSize(presentation: Presentation, error: string | null = null) {
  const capsule = error ? capsuleSizes.processing : capsuleSizes[presentation.kind]
  return { width: capsule.width + 8, height: capsule.height + (presentation.kind === 'idle' ? 8 : 24) }
}
export const barCount = 10

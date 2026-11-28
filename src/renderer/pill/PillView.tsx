import { useRef } from 'react'
import type { PointerEvent } from 'react'
import type { Session } from '../../shared/session'

export const indicators: Record<Session['state'], { label: string; style: string; inFlight: boolean; recording: boolean }> = {
  recording: { label: 'Recording', style: 'recording', inFlight: true, recording: true },
  transcribing: { label: 'Transcribing', style: 'processing', inFlight: true, recording: false },
  cleaning: { label: 'Cleaning', style: 'processing', inFlight: true, recording: false },
  ready: { label: 'Ready', style: 'ready', inFlight: true, recording: false },
  delivering: { label: 'Delivering', style: 'ready', inFlight: true, recording: false },
  delivered: { label: 'Delivered', style: '', inFlight: false, recording: false },
  cancelled: { label: 'Cancelled', style: '', inFlight: false, recording: false },
  failed: { label: 'Failed', style: '', inFlight: false, recording: false },
}

type Props = {
  sessions: readonly Session[]
  level: number
  error: string | null
  onToggle: () => void
  onDragStart: () => void
  onDragMove: (delta: { dx: number; dy: number }) => void
  onDragEnd: () => void
}

type Gesture = { x: number; y: number; phase: 'pressed' | 'dragging' }

export function PillView({ sessions, level, error, onToggle, onDragStart, onDragMove, onDragEnd }: Props) {
  const gesture = useRef<Gesture | null>(null)
  const active = sessions.filter(session => indicators[session.state].inFlight)
  const recording = active.some(session => indicators[session.state].recording)
  function finish(event: PointerEvent<HTMLButtonElement>, cancelled = false): void {
    const current = gesture.current
    gesture.current = null
    if (!current) return
    event.currentTarget.releasePointerCapture(event.pointerId)
    if (current.phase === 'dragging') onDragEnd()
    else if (!cancelled) onToggle()
  }
  return (
    <button
      className={`pill ${active.length ? 'active' : ''} ${error ? 'blocked' : ''}`}
      aria-label={error ? `${error}. Try again` : recording ? 'Stop recording' : 'Start recording'}
      onClick={event => { if (event.detail === 0) onToggle() }}
      onPointerDown={event => {
        if (event.button !== 0) return
        gesture.current = { x: event.screenX, y: event.screenY, phase: 'pressed' }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        const current = gesture.current
        if (!current) return
        const delta = { dx: event.screenX - current.x, dy: event.screenY - current.y }
        if (current.phase === 'pressed' && Math.hypot(delta.dx, delta.dy) >= 5) {
          current.phase = 'dragging'
          onDragStart()
        }
        if (current.phase === 'dragging') onDragMove(delta)
      }}
      onPointerUp={event => { finish(event) }}
      onPointerCancel={event => { finish(event, true) }}
    >
      <span className="mic" aria-hidden="true">{recording ? '■' : '●'}</span>
      <span className="caption">{error ?? (recording ? 'Listening' : 'OpenYap')}</span>
      <span className="sessions" aria-live="polite">
        {active.map(session => {
          const indicator = indicators[session.state]
          return <span key={session.id} className={`indicator ${indicator.style}`} data-session-id={session.id} data-state={session.state} aria-label={`Session ${session.seq}: ${indicator.label}`} />
        })}
      </span>
      {recording && <span className="meter" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={1} aria-valuenow={level} style={{ transform: `scaleY(${0.15 + level * 0.85})` }} />}
    </button>
  )
}

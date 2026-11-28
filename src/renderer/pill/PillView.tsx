import { useRef } from 'react'
import type { PointerEvent, Ref } from 'react'
import { barCount, capsuleSizes, indicators, presentationOf } from '../../shared/pill'
import type { Presentation } from '../../shared/pill'
import type { Session } from '../../shared/session'

type Props = {
  sessions: readonly Session[]
  barsRef?: Ref<HTMLDivElement>
  error: string | null
  onToggle: () => void
  onCancel: () => void
  onDragStart: () => void
  onDragMove: (delta: { dx: number; dy: number }) => void
  onDragEnd: () => void
}
type Gesture = { x: number; y: number; phase: 'pressed' | 'dragging' }

function Cross() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
}
function Check() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>
}
function Sparkle() {
  return <svg className="sparkle" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 1c2 10 5 13 15 15-10 2-13 5-15 15C14 21 11 18 1 16 11 14 14 11 16 1Z" /></svg>
}

function Content({ kind, active, label, barsRef, onToggle, onCancel }: Pick<Props, 'barsRef' | 'onToggle' | 'onCancel'> & { kind: Presentation['kind']; active: boolean; label: string }) {
  switch (kind) {
    case 'idle':
      return <span className="idle-dots" aria-hidden="true">{Array.from({ length: barCount }, (_, index) => <i key={index} />)}</span>
    case 'recording':
      return <>
        <button className="control" data-control aria-label="Cancel recording" onClick={onCancel}><Cross /></button>
        <div className="audio-bars" ref={barsRef} role="img" aria-label="Live microphone audio levels">
          {active && Array.from({ length: barCount }, (_, index) => <i className="audio-bar" key={index} data-bar={index} />)}
        </div>
        <button className="control" data-control aria-label="Confirm recording" onClick={onToggle}><Check /></button>
      </>
    case 'processing':
      return <><span className="status-label">{label}</span><Sparkle /></>
  }
}

export function PillView({ sessions, barsRef, error, onToggle, onCancel, onDragStart, onDragMove, onDragEnd }: Props) {
  const gesture = useRef<Gesture | null>(null)
  const presentation = presentationOf(sessions)
  const active = sessions.filter(session => indicators[session.state].kind !== 'idle')
  const processing = presentationOf(sessions.filter(session => indicators[session.state].kind === 'processing'))
  const label = processing.kind === 'processing' ? processing.label : 'Pasting…'
  const kinds: readonly Presentation['kind'][] = ['idle', 'recording', 'processing']
  const size = error ? capsuleSizes.processing : capsuleSizes[presentation.kind]
  const interactiveBody = presentation.kind !== 'recording'
  function finish(event: PointerEvent<HTMLDivElement>, cancelled = false): void {
    const current = gesture.current
    gesture.current = null
    if (!current) return
    event.currentTarget.releasePointerCapture(event.pointerId)
    if (current.phase === 'dragging') onDragEnd()
    else if (!cancelled && interactiveBody) onToggle()
  }
  return <>
    {active.length > 0 && <div className={`session-dots ${active.length === 1 ? 'single' : ''}`} aria-live="polite">
      {active.map(session => <span role="img" key={session.id} className={`session-dot ${indicators[session.state].style}`} data-session-id={session.id} data-state={session.state} aria-label={`Session ${session.seq}: ${indicators[session.state].label}`} />)}
    </div>}
    <div
      className={`capsule ${presentation.kind} ${error ? 'blocked' : ''}`}
      style={size}
      role={interactiveBody ? 'button' : 'group'}
      tabIndex={interactiveBody ? 0 : undefined}
      aria-label={error ? `${error}. Try again` : interactiveBody ? 'Start recording' : 'Recording controls'}
      data-presentation={presentation.kind}
      onClick={event => {
        if (event.detail === 0 && interactiveBody) onToggle()
      }}
      onKeyDown={event => {
        if (interactiveBody && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onToggle()
        }
      }}
      onPointerDown={event => {
        if (event.button !== 0 || (event.target instanceof Element && event.target.closest('[data-control]'))) return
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
      {kinds.map(kind => {
        const active = !error && presentation.kind === kind
        return <div className={`capsule-content ${kind}-content`} key={kind} data-active={active} aria-hidden={!active} inert={!active}>
          <Content kind={kind} active={active} label={label} barsRef={barsRef} onToggle={onToggle} onCancel={onCancel} />
        </div>
      })}
      <div className="capsule-content blocked-content" data-active={Boolean(error)} aria-hidden={!error} inert={!error}>
        <span className="blocked-label">{error}</span>
      </div>
    </div>
  </>
}

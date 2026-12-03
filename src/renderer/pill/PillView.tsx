import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, PointerEvent, Ref } from 'react'
import {
  barCount,
  capsuleSize,
  indicators,
  noticeExpanded,
  noticeTextHeight,
  noticeWidth,
  pillWindowSize,
  presentationOf,
  processingLabels,
} from '@shared/pill'
import type { PillNotice, Presentation } from '@shared/pill'
import type { Session } from '@shared/session'

type Props = {
  sessions: readonly Session[]
  barsRef?: Ref<HTMLDivElement>
  notice: PillNotice | null
  configured: boolean
  hidden: boolean
  onHover(hovered: boolean): void
  onToggle: () => void
  onCancel: () => void
  onDragStart: () => void
  onDragMove: (delta: { dx: number; dy: number }) => void
  onDragEnd: () => void
}

type Gesture = { x: number; y: number; phase: 'pressed' | 'dragging' }

function watchViewportHeight(notify: () => void): () => void {
  window.addEventListener('resize', notify)

  return () => {
    window.removeEventListener('resize', notify)
  }
}

// The CSS staggers dots and letters by their position.
const position = (index: number): CSSProperties => ({ ['--i' as string]: index })

function Cross() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  )
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m5 12 5 5L20 7" />
    </svg>
  )
}

function Alert() {
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label="Error">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5M12 16.5v.01" />
    </svg>
  )
}

function Notice({ notice, expanded }: { notice: PillNotice; expanded: boolean }) {
  const text = useRef<HTMLParagraphElement>(null)
  const [clipped, setClipped] = useState(false)

  // Measured on one line with the hint absent. If the text is cut then, it stays cut with the hint.
  useLayoutEffect(() => {
    const element = text.current

    if (element && !expanded) setClipped(element.scrollWidth > element.clientWidth)
  }, [expanded])

  return (
    <div
      className={`pill-notice ${notice.kind}`}
      role={notice.kind === 'error' ? 'alert' : 'status'}
      data-expanded={expanded}
      style={{
        maxWidth: noticeWidth,
        ['--text-height' as string]: `${noticeTextHeight(notice, true)}px`,
      }}
    >
      {notice.kind === 'error' && <Alert />}
      <p ref={text}>{notice.message}</p>
      {clipped && !expanded && <span className="notice-more">more</span>}
    </div>
  )
}

function Working() {
  return (
    <span className="working" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  )
}

function Content({
  kind,
  active,
  label,
  barsRef,
  onToggle,
  onCancel,
}: Pick<Props, 'barsRef' | 'onToggle' | 'onCancel'> & {
  kind: Presentation['kind']
  active: boolean
  label: string
}) {
  switch (kind) {
    case 'idle':
      return (
        <span className="idle-dots" aria-hidden="true">
          {Array.from({ length: barCount }, (_, index) => (
            <i key={index} style={position(index)} />
          ))}
        </span>
      )
    case 'recording':
      return (
        <>
          <button className="control" data-control aria-label="Cancel recording" onClick={onCancel}>
            <Cross />
          </button>
          <div
            className="audio-bars"
            ref={barsRef}
            role="img"
            aria-label="Live microphone audio levels"
          >
            {active &&
              Array.from({ length: barCount }, (_, index) => (
                <i className="audio-bar" key={index} data-bar={index} />
              ))}
          </div>
          <button
            className="control"
            data-control
            aria-label="Confirm recording"
            onClick={onToggle}
          >
            <Check />
          </button>
        </>
      )
    case 'processing':
      return (
        <span className="processing-status">
          <span className="status-label" role="status" aria-label={label} key={label}>
            <span aria-hidden="true">
              {Array.from(label, (letter, index) => (
                <span className="status-letter" key={index} style={position(index)}>
                  {letter}
                </span>
              ))}
            </span>
          </span>
          <Working />
        </span>
      )
  }
}

export function PillView({
  sessions,
  barsRef,
  notice,
  configured,
  hidden,
  onHover,
  onToggle,
  onCancel,
  onDragStart,
  onDragMove,
  onDragEnd,
}: Props) {
  const gesture = useRef<Gesture | null>(null)
  const [hovered, setHovered] = useState(false)

  if (hidden && hovered) setHovered(false)

  const presentation = presentationOf(sessions)
  const active = sessions.filter((session) => indicators[session.state].kind !== 'idle')

  const processing = presentationOf(
    sessions.filter((session) => indicators[session.state].kind === 'processing'),
  )

  const label = processing.kind === 'processing' ? processing.label : processingLabels.pasting.label
  const kinds: readonly Presentation['kind'][] = ['idle', 'recording', 'processing']
  const size = capsuleSize(presentation)
  const interactiveBody = presentation.kind !== 'recording'

  // Main grows the window when the pointer arrives. The full text waits until the window has the
  // room, so no frame draws the notice past the edge.
  const room = useSyncExternalStore(
    watchViewportHeight,
    () => window.innerHeight,
    () => Infinity,
  )

  const expanded =
    notice !== null &&
    noticeExpanded(
      notice,
      !hidden && hovered && room >= pillWindowSize(presentation, notice, true).height,
    )

  function finish(event: PointerEvent<HTMLDivElement>, cancelled = false): void {
    const current = gesture.current

    gesture.current = null
    if (!current) return

    event.currentTarget.releasePointerCapture(event.pointerId)
    if (current.phase === 'dragging') onDragEnd()
    else if (!cancelled && interactiveBody) onToggle()
  }

  return (
    <div
      className={`pill-surface ${hidden ? 'hidden' : ''}`}
      data-hidden={hidden}
      aria-hidden={hidden}
      inert={hidden}
      onPointerEnter={() => {
        if (hidden) return

        setHovered(true)
        onHover(true)
      }}
      onPointerLeave={() => {
        setHovered(false)
        onHover(false)
      }}
    >
      {notice && (
        <Notice key={`${notice.kind}:${notice.message}`} notice={notice} expanded={expanded} />
      )}
      {active.length > 0 && (
        <div
          className={`session-dots ${active.length === 1 ? 'single' : ''}`}
          style={{ maxWidth: size.width }}
          aria-live="polite"
        >
          {active.map((session) => (
            <span
              role="img"
              key={session.id}
              className={`session-dot ${indicators[session.state].style}`}
              data-session-id={session.id}
              data-state={session.state}
              aria-label={`Session ${session.seq}: ${indicators[session.state].label}`}
            />
          ))}
        </div>
      )}
      <div
        className={`capsule ${presentation.kind} ${configured ? '' : 'disabled'}`}
        style={size}
        role={interactiveBody ? 'button' : 'group'}
        tabIndex={interactiveBody ? 0 : undefined}
        aria-disabled={!configured && presentation.kind === 'idle'}
        aria-label={interactiveBody ? 'Start recording' : 'Recording controls'}
        data-presentation={presentation.kind}
        data-configured={configured}
        onClick={(event) => {
          if (event.detail === 0 && interactiveBody) onToggle()
        }}
        onKeyDown={(event) => {
          if (interactiveBody && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault()
            onToggle()
          }
        }}
        onPointerDown={(event) => {
          if (
            event.button !== 0 ||
            (event.target instanceof Element && event.target.closest('[data-control]'))
          )
            return

          gesture.current = { x: event.screenX, y: event.screenY, phase: 'pressed' }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          const current = gesture.current

          if (!current) return

          const delta = { dx: event.screenX - current.x, dy: event.screenY - current.y }

          if (current.phase === 'pressed' && Math.hypot(delta.dx, delta.dy) >= 5) {
            current.phase = 'dragging'
            onDragStart()
          }
          if (current.phase === 'dragging') onDragMove(delta)
        }}
        onPointerUp={(event) => {
          finish(event)
        }}
        onPointerCancel={(event) => {
          finish(event, true)
        }}
      >
        {kinds.map((kind) => {
          const active = presentation.kind === kind

          return (
            <div
              className={`capsule-content ${kind}-content`}
              key={kind}
              data-active={active}
              aria-hidden={!active}
              inert={!active}
            >
              <Content
                kind={kind}
                active={active}
                label={label}
                barsRef={barsRef}
                onToggle={onToggle}
                onCancel={onCancel}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

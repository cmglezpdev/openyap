import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { CSSProperties, HTMLAttributes, PointerEvent, Ref } from 'react'
import {
  barCount,
  notchLayouts,
  notchStripHeight,
  notchContentHeight,
  notchIslandWidth,
  notchWing,
  capsuleSize,
  indicators,
  noticeExpanded,
  noticeTextHeight,
  noticeWidth,
  pillWindowSize,
  presentationOf,
  processingLabels,
} from '@shared/pill'
import type { DoneSummary, PillNotice, Presentation, PillPlacement } from '@shared/pill'
import { costText, wordsText } from './summary'
import { recordedSeconds } from '@shared/session'
import type { Session } from '@shared/session'
import { Tape } from './Tape'

type Props = {
  sessions: readonly Session[]
  summary?: DoneSummary | null
  placement?: PillPlacement
  level?: () => number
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

type Hover = Pick<HTMLAttributes<HTMLDivElement>, 'onPointerMove' | 'onPointerLeave'>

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

function Notice({
  notice,
  expanded,
  width = noticeWidth,
  icon = true,
}: {
  notice: PillNotice
  expanded: boolean
  width?: number
  icon?: boolean
}) {
  const text = useRef<HTMLParagraphElement>(null)
  const [clipped, setClipped] = useState(false)

  // Measured on one line with the hint absent. If the text is cut then, it stays cut with the hint.
  // The island's width animates, so the line is measured again whenever its box changes.
  useLayoutEffect(() => {
    const element = text.current

    if (!element || expanded) return

    const measure = (): void => setClipped(element.scrollWidth > element.clientWidth)
    const observer = new ResizeObserver(measure)

    measure()
    observer.observe(element)

    return () => observer.disconnect()
  }, [expanded])

  return (
    <div
      className={`pill-notice ${notice.kind}`}
      role={notice.kind === 'error' ? 'alert' : 'status'}
      data-expanded={expanded}
      style={{
        maxWidth: width,
        ['--text-height' as string]: `${noticeTextHeight(notice, true, width)}px`,
      }}
    >
      {icon && notice.kind === 'error' && <Alert />}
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

function SessionDots({ sessions, width }: { sessions: readonly Session[]; width: number }) {
  const active = sessions.filter((session) => indicators[session.state].kind !== 'idle')

  if (active.length === 0) return null

  return (
    <div
      className={`session-dots ${active.length === 1 ? 'single' : ''}`}
      style={{ maxWidth: width }}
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
  )
}

function durationText(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))

  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const wholeSeconds = (startedAt: number): number =>
  Math.max(0, Math.floor((Date.now() - startedAt) / 1000))

// Ticks on the recording's own second boundaries, so the timer reads what the frozen length will
// read when the user confirms.
function Elapsed({ startedAt }: { startedAt: number }) {
  const watch = useCallback(
    (notify: () => void) => {
      let timer: ReturnType<typeof setTimeout>

      function tick(): void {
        notify()
        timer = setTimeout(tick, 1000 - ((Date.now() - startedAt) % 1000))
      }

      timer = setTimeout(tick, 1000 - ((Date.now() - startedAt) % 1000))

      return () => {
        clearTimeout(timer)
      }
    },
    [startedAt],
  )

  const seconds = useSyncExternalStore(
    watch,
    () => wholeSeconds(startedAt),
    () => 0,
  )

  return (
    <span className="notch-elapsed" aria-label="Recording duration">
      {durationText(seconds)}
    </span>
  )
}

const silent = (): number => 0

// The outer margin plus the gap to the camera on each wing that fits its text.
const notchWingPadding = 26
// Without a camera, the island drops as a nub this wide before its wings grow.
const notchNubWidth = 24

// The island drops to its full height before its wings grow. Keep equal to the .notch-row transition.
export const notchDropMs = 90

function NotchIsland({
  placement,
  sessions,
  notice,
  summary,
  expanded,
  hidden,
  level,
  pointer,
  onCancel,
  onToggle,
}: Pick<Props, 'sessions' | 'notice' | 'summary' | 'hidden' | 'onCancel' | 'onToggle'> & {
  placement: Extract<PillPlacement, { kind: 'notch' }>
  expanded: boolean
  level(): number
  pointer: Hover
}) {
  const presentation = presentationOf(sessions)
  const recording = sessions.find((session) => session.state === 'recording')
  const layout = notchLayouts[placement.layout]
  const height = placement.camera?.height ?? notchStripHeight
  const full = notchIslandWidth(placement)
  const camera = placement.camera?.width ?? 0
  const leftContent = useRef<HTMLDivElement>(null)
  const rightContent = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<number | null>(null)
  const done = presentation.kind === 'idle' ? (summary ?? null) : null
  const [last, setLast] = useState({ notice, done })

  const processing =
    presentation.kind === 'processing'
      ? sessions.find((session) => session.id === presentation.id)
      : undefined

  const recorded = processing ? recordedSeconds(processing) : null
  const invisible = hidden || (presentation.kind === 'idle' && notice === null && done === null)
  const [dropped, setDropped] = useState(!invisible)

  if (invisible && dropped) setDropped(false)

  useEffect(() => {
    if (invisible) return

    const timer = setTimeout(() => {
      setDropped(true)
    }, notchDropMs)

    return () => {
      clearTimeout(timer)
    }
  }, [invisible])

  // What showed last stays while the island folds away, so it leaves with the island.
  if (!invisible && (notice !== last.notice || done !== last.done)) setLast({ notice, done })

  const shown = invisible ? last.notice : notice
  const shownDone = invisible ? last.done : done

  // The words sit left of the camera and the cost right of it, so the island stays narrow.
  const words = shownDone?.words == null ? null : wordsText(shownDone.words)
  const cost = shownDone?.costUsd == null ? null : costText(shownDone.costUsd)

  useLayoutEffect(() => {
    const left = leftContent.current
    const right = rightContent.current

    if (!left || !right) return

    const observer = new ResizeObserver(() => {
      setFit(Math.max(left.offsetWidth, right.offsetWidth))
    })

    observer.observe(left)
    observer.observe(right)

    return () => {
      observer.disconnect()
    }
  }, [])

  // Recording and notices use the layout's width. Status and summary fold the wings to fit their
  // text, and a summary may widen them up to Wide's.
  const wing = notchWing(placement.layout, shownDone !== null)

  const width = !dropped
    ? camera || notchNubWidth
    : recording || shown || fit === null
      ? full
      : camera + 2 * Math.min(wing, fit + notchWingPadding)

  return (
    <div
      className="notch-surface"
      data-hidden={invisible}
      aria-hidden={invisible}
      inert={invisible}
    >
      <div className="notch-shape" style={{ width }}>
        <div
          className="notch-island"
          data-layout={placement.layout}
          data-presentation={presentation.kind}
          {...pointer}
        >
          <div
            className="notch-row"
            style={{
              height: invisible ? 0 : height,
              ['--camera' as string]: `${camera}px`,
              ['--text-room' as string]: `${wing - notchWingPadding}px`,
            }}
            role={shownDone ? 'status' : 'group'}
            aria-label={
              recording
                ? 'Recording controls'
                : shownDone
                  ? 'Pasted dictation summary'
                  : 'Dictation status'
            }
          >
            {recording && (
              <>
                <div className="notch-wave" data-behind-camera={layout.tapeBehindCamera}>
                  <Tape level={level} />
                </div>
                <span className="notch-recording-dot" aria-label="Recording" role="img" />
              </>
            )}
            <div className="notch-left">
              <div className="notch-content" ref={leftContent}>
                {presentation.kind === 'processing' && (
                  <>
                    <span className="notch-status" role="status">
                      {presentation.label}
                    </span>
                    <Working />
                  </>
                )}
                {shownDone && (
                  <span className="notch-done">
                    <Check />
                    <span className="notch-text">{words ?? 'Pasted'}</span>
                  </span>
                )}
                {presentation.kind === 'idle' && shown && !shownDone && (
                  <span className="notch-notice-label" data-kind={shown.kind}>
                    {shown.kind === 'error' && <Alert />}
                    {shown.kind === 'error' ? 'Failed' : 'Setup'}
                  </span>
                )}
              </div>
            </div>
            <div className="notch-right">
              <div className="notch-content" ref={rightContent}>
                {recording && (
                  <>
                    <Elapsed key={recording.id} startedAt={recording.startedAt} />
                    <button className="control" aria-label="Cancel recording" onClick={onCancel}>
                      <Cross />
                    </button>
                    <button className="control" aria-label="Confirm recording" onClick={onToggle}>
                      <Check />
                    </button>
                  </>
                )}
                {cost && <span className="notch-summary">{cost}</span>}
                {recorded !== null && (
                  <span className="notch-elapsed" aria-label="Recording duration">
                    {durationText(recorded)}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="notch-drawer" data-open={shown !== null && !invisible}>
            <div>
              {shown && (
                <Notice
                  key={`${shown.kind}:${shown.message}`}
                  notice={shown}
                  expanded={expanded}
                  width={full}
                  icon={false}
                />
              )}
            </div>
          </div>
        </div>
      </div>
      <SessionDots sessions={sessions} width={full} />
    </div>
  )
}

export function PillView({
  sessions,
  placement = { kind: 'floating' },
  summary = null,
  level = silent,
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

  const [showing, setShowing] = useState(notice !== null)

  if (hidden && hovered) setHovered(false)

  // As in main, a pointer resting where the user clicked ✓ does not open a notice that appears under it.
  if (showing !== (notice !== null)) {
    setShowing(notice !== null)
    if (notice !== null) setHovered(false)
  }

  const presentation = presentationOf(sessions)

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
      !hidden &&
        hovered &&
        room >=
          (placement.kind === 'notch'
            ? notchContentHeight(placement, notice, true)
            : pillWindowSize(presentation, notice, true).height),
    )

  // A window that resizes under a still pointer gets leave and enter from macOS. Only a pointer that
  // moves counts as hovering, so a notice that appears where the user clicked ✓ still leaves on time.
  const pointer: Hover = {
    onPointerMove(event) {
      if (hidden || hovered || (event.movementX === 0 && event.movementY === 0)) return

      setHovered(true)
      onHover(true)
    },
    onPointerLeave() {
      setHovered(false)
      onHover(false)
    },
  }

  if (placement.kind === 'notch')
    return (
      <NotchIsland
        placement={placement}
        sessions={sessions}
        notice={notice}
        summary={summary}
        expanded={expanded}
        hidden={hidden}
        level={level}
        onToggle={onToggle}
        onCancel={onCancel}
        pointer={pointer}
      />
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
      {...pointer}
    >
      {notice && (
        <Notice key={`${notice.kind}:${notice.message}`} notice={notice} expanded={expanded} />
      )}
      <SessionDots sessions={sessions} width={size.width} />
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

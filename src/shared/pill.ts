import { z } from 'zod'
import type { Session, SessionId } from './session'

export const pillNotice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('error'), message: z.string() }).strict(),
  z.object({ kind: z.literal('setup'), message: z.string() }).strict(),
])

export type PillNotice = z.infer<typeof pillNotice>
export const noticeWidth = 320

const noticeLineHeight = 16
const noticeChrome = 18
const noticeExpandedLines = 10

// A conservative estimate: 28 characters fit on a line even in wide capitals, so the window is
// never shorter than the text. Real text takes fewer lines and the extra room stays transparent.
const noticeCharsPerLine = 28

const noticeLines = (message: string): number =>
  message
    .split('\n')
    .reduce((lines, line) => lines + Math.max(1, Math.ceil(line.length / noticeCharsPerLine)), 0)

// A setup hint is short and always shows in full. An error shows one line until the pointer is over
// the pill, then up to ten lines, and scrolls past that.
export const noticeExpanded = (notice: PillNotice, hovered: boolean): boolean =>
  notice.kind === 'setup' || hovered

// The tallest the text may grow. The notice scrolls past it, so it never outgrows the window.
export const noticeTextHeight = (notice: PillNotice, expanded: boolean): number =>
  (expanded ? Math.min(noticeExpandedLines, noticeLines(notice.message)) : 1) * noticeLineHeight

export const noticeHeight = (notice: PillNotice, expanded: boolean): number =>
  noticeTextHeight(notice, expanded) + noticeChrome

type Indicator = {
  label: string
  status: string
  style: string
  kind: 'idle' | 'recording' | 'processing'
}

export const indicators: Record<Session['state'], Indicator> = {
  recording: { label: 'Recording', status: 'Recording', style: 'recording', kind: 'recording' },
  transcribing: {
    label: 'Transcribing',
    status: 'Transcribing…',
    style: 'processing',
    kind: 'processing',
  },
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
  const active = sessions.filter((session) => indicators[session.state].kind !== 'idle')
  const recording = active.find((session) => indicators[session.state].kind === 'recording')

  if (recording) return { kind: 'recording', id: recording.id }

  const oldest = active.reduce<Session | undefined>(
    (first, session) => (!first || session.seq < first.seq ? session : first),
    undefined,
  )

  return oldest
    ? { kind: 'processing', state: oldest.state, label: indicators[oldest.state].status }
    : { kind: 'idle' }
}

export const capsuleSizes: Record<Presentation['kind'], { width: number; height: number }> = {
  idle: { width: 104, height: 26 },
  recording: { width: 128, height: 32 },
  processing: { width: 156, height: 28 },
}

// Transparent room around the content on every side. The spring size change overshoots by about
// 16 percent of the change (4.3 px at most per side), the idle hover scale adds 3.7 px, and the
// soft shadow reaches 10 px. The window never clips any of them.
export const windowMargin = 12
export const sizeTransitionMs = 520

const sessionDotsRow = 8

export function pillWindowSize(
  presentation: Presentation,
  notice: PillNotice | null = null,
  hovered = false,
) {
  const capsule = capsuleSizes[presentation.kind]

  return {
    width: (notice ? Math.max(noticeWidth, capsule.width) : capsule.width) + 2 * windowMargin,
    height:
      capsule.height +
      2 * windowMargin +
      (presentation.kind === 'idle' ? 0 : sessionDotsRow) +
      (notice ? noticeHeight(notice, noticeExpanded(notice, hovered)) + 4 : 0),
  }
}

export const barCount = 10

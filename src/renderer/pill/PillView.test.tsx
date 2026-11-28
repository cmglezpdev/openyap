import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { intents } from '../../shared/ipc'
import type { Session } from '../../shared/session'
import { PillView } from './PillView'

const id = intents.captureFailed.parse({ id: '00000000-0000-4000-8000-000000000001', error: 'test' }).id
const base = { id, seq: 1, audioPath: 'one.webm', rawText: 'raw', finalText: 'final' }
const cases: Record<Session['state'], { session: Session; label: string | null }> = {
  recording: { session: { ...base, state: 'recording', startedAt: 0 }, label: 'Recording' },
  transcribing: { session: { ...base, state: 'transcribing' }, label: 'Transcribing' },
  cleaning: { session: { ...base, state: 'cleaning' }, label: 'Cleaning' },
  ready: { session: { ...base, state: 'ready' }, label: 'Ready' },
  delivering: { session: { ...base, state: 'delivering' }, label: 'Delivering' },
  delivered: { session: { ...base, state: 'delivered' }, label: null },
  cancelled: { session: { ...base, state: 'cancelled' }, label: null },
  failed: { session: { ...base, state: 'failed', error: 'offline', step: 'transcribing' }, label: null },
}
const actions = { onToggle() {}, onDragStart() {}, onDragMove() {}, onDragEnd() {} }

for (const [state, { session, label }] of Object.entries(cases)) {
  test(`pill renders ${state} with the required indicator`, () => {
    const html = renderToStaticMarkup(<PillView sessions={[session]} level={0.5} error={null} {...actions} />)
    if (label) expect(html).toContain(`aria-label="Session 1: ${label}"`)
    else expect(html).not.toContain('data-session-id')
    expect(html.includes('role="meter"')).toBe(state === 'recording')
  })
}
test('pill shows one indicator per session in flight and a visible permission failure', () => {
  const sessions = [cases.recording.session, { ...cases.transcribing.session, id: intents.captureFailed.parse({ id: '00000000-0000-4000-8000-000000000002', error: 'test' }).id, seq: 2 }, cases.delivered.session]
  const html = renderToStaticMarkup(<PillView sessions={sessions} level={0} error={null} {...actions} />)
  expect(html.match(/data-session-id/g)).toHaveLength(2)
  const blocked = renderToStaticMarkup(<PillView sessions={[]} level={0} error="Microphone blocked" {...actions} />)
  expect(blocked).toContain('Microphone blocked')
  expect(blocked).not.toContain('data-session-id')
})

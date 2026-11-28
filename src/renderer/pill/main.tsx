import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Session } from '../../shared/session'
import { createCapture } from './capture'
import { PillView } from './PillView'
import './pill.css'

function Pill() {
  const [sessions, setSessions] = useState<readonly Session[]>([])
  const [level, setLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const api = window.openyap
    const capture = createCapture(api, setLevel)
    const off = [api.onSessions(setSessions), api.onCaptureCommand(capture.command), api.onCaptureError(setError)]
    api.loaded(undefined)
    return () => {
      off.forEach(unsubscribe => { unsubscribe() })
      capture.dispose()
    }
  }, [])
  return <PillView sessions={sessions} level={level} error={error}
    onToggle={() => { window.openyap.toggle(undefined) }}
    onDragStart={() => { window.openyap.dragStart(undefined) }}
    onDragMove={window.openyap.dragMove}
    onDragEnd={() => { window.openyap.dragEnd(undefined) }} />
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing pill root')
createRoot(root).render(<Pill />)

import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { PillNotice } from '../../shared/pill'
import type { Session } from '../../shared/session'
import { createCapture } from './capture'
import { PillView } from './PillView'
import './pill.css'

function Pill() {
  const [sessions, setSessions] = useState<readonly Session[]>([])
  const bars = useRef<HTMLDivElement>(null)
  const [notice, setNotice] = useState<PillNotice | null>(null)
  const [configured, setConfigured] = useState(false)
  useEffect(() => {
    const api = window.openyap
    const capture = createCapture(api, levels => {
      levels.forEach((level, index) => { bars.current?.style.setProperty(`--bar-${index}`, level.toFixed(4)) })
    })
    const off = [api.onSessions(setSessions), api.onCaptureCommand(capture.command), api.onNotice(setNotice), api.onConfigured(setConfigured)]
    api.loaded()
    return () => {
      off.forEach(unsubscribe => { unsubscribe() })
      capture.dispose()
    }
  }, [])
  return <PillView sessions={sessions} barsRef={bars} notice={notice} configured={configured} onHover={window.openyap.hover}
    onToggle={() => { window.openyap.toggle() }}
    onCancel={() => { window.openyap.cancel() }}
    onDragStart={() => { window.openyap.dragStart() }}
    onDragMove={window.openyap.dragMove}
    onDragEnd={() => { window.openyap.dragEnd() }} />
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing pill root')
createRoot(root).render(<Pill />)

import { useState } from 'react'
import type { SettingsView } from '../../../shared/app-ipc'
import { recordingSound, recordingSoundLabels } from '../../../shared/sounds'
import type { RecordingSound } from '../../../shared/sounds'
import { createSoundPlayer } from '../../sounds/player'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { NativeSelect, NativeSelectOption } from '../components/ui/native-select'

export function SoundCard({ sound, onSaved }: { sound: RecordingSound; onSaved(settings: SettingsView): void }) {
  const [player] = useState(createSoundPlayer)
  const [saving, setSaving] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')

  async function save(value: string): Promise<void> {
    setSaving(true)
    setError('')
    try {
      const reply = await window.openyapApp.saveRecordingSound({ recordingSound: recordingSound.parse(value) })
      if (reply.ok) onSaved(reply.value)
      else setError(reply.error)
    } catch { setError('Could not save the recording sound') } finally { setSaving(false) }
  }

  async function preview(): Promise<void> {
    setPlaying(true)
    setError('')
    try {
      await player.play(sound, 'start')
      await player.play(sound, 'stop')
    } catch { setError('Could not play the recording sound') } finally { setPlaying(false) }
  }

  return <Card aria-label="Recording sound" className="md:col-span-2">
    <CardHeader><CardTitle>Recording sound</CardTitle></CardHeader>
    <CardContent className="grid gap-3">
      <p className="text-xs text-muted-foreground">Play a sound when recording starts and stops.</p>
      <div className="flex items-center gap-2">
        <NativeSelect aria-label="Recording sound" value={sound} disabled={saving || playing} onChange={event => { void save(event.target.value) }}>
          {recordingSound.options.map(value => <NativeSelectOption key={value} value={value}>{recordingSoundLabels[value]}</NativeSelectOption>)}
        </NativeSelect>
        <Button type="button" variant="secondary" disabled={saving || playing || sound === 'off'} onClick={() => { void preview() }}>Play</Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </CardContent>
  </Card>
}

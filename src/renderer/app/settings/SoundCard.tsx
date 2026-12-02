import { useState } from 'react'
import type { SettingsView } from '@shared/app-ipc'
import { recordingSound, recordingSoundLabels } from '@shared/sounds'
import type { RecordingSound } from '@shared/sounds'
import { createSoundPlayer } from '@renderer/sounds/player'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

export function SoundCard({
  sound,
  pauseMedia,
  onSaved,
}: {
  sound: RecordingSound
  pauseMedia: boolean
  onSaved(settings: SettingsView): void
}) {
  const [mediaEnabled, setMediaEnabled] = useState(pauseMedia)
  const [player] = useState(createSoundPlayer)
  const [saving, setSaving] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')

  async function save(value: string): Promise<void> {
    setSaving(true)
    setError('')

    try {
      const reply = await window.openyapApp.saveRecordingSound({
        recordingSound: recordingSound.parse(value),
      })

      if (reply.ok) onSaved(reply.value)
      else setError(reply.error)
    } catch {
      setError('Could not save the recording sound')
    } finally {
      setSaving(false)
    }
  }

  async function savePauseMedia(value: boolean): Promise<void> {
    setMediaEnabled(value)
    setSaving(true)
    setError('')

    try {
      const reply = await window.openyapApp.savePauseMedia({ pauseMedia: value })

      if (reply.ok) onSaved(reply.value)
      else {
        setMediaEnabled(pauseMedia)
        setError(reply.error)
      }
    } catch {
      setMediaEnabled(pauseMedia)
      setError('Could not save the media setting')
    } finally {
      setSaving(false)
    }
  }

  async function preview(): Promise<void> {
    setPlaying(true)
    setError('')

    try {
      await player.play(sound, 'start')
      await player.play(sound, 'stop')
    } catch {
      setError('Could not play the recording sound')
    } finally {
      setPlaying(false)
    }
  }

  return (
    <Card aria-label="Recording sound" className="md:col-span-2">
      <CardHeader>
        <CardTitle>Recording sound</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p className="text-xs text-muted-foreground">
          Play a sound when recording starts and stops.
        </p>
        <div className="flex items-center gap-2">
          <NativeSelect
            aria-label="Recording sound"
            value={sound}
            disabled={saving || playing}
            onChange={(event) => {
              void save(event.target.value)
            }}
          >
            {recordingSound.options.map((value) => (
              <NativeSelectOption key={value} value={value}>
                {recordingSoundLabels[value]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button
            type="button"
            variant="secondary"
            disabled={saving || playing || sound === 'off'}
            onClick={() => {
              void preview()
            }}
          >
            Play
          </Button>
        </div>
        <Label>
          <Checkbox
            checked={mediaEnabled}
            disabled={saving}
            onCheckedChange={(checked) => {
              void savePauseMedia(checked)
            }}
          />
          Pause media while recording
        </Label>
        {error && (
          <Alert variant="destructive" size="inline">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}

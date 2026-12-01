import { useEffect, useRef, useState } from 'react'
import { PlayIcon, SquareIcon } from 'lucide-react'
import { toast } from 'sonner'
import { recordingSound, recordingSoundLabels } from '@shared/sounds'
import type { RecordingSound, SoundCue } from '@shared/sounds'
import { createSoundPlayer } from '@renderer/sounds/player'
import { Button } from '@/components/ui/button'
import { ItemGroup } from '@/components/ui/item'
import { RadioGroup } from '@/components/ui/radio-group'
import { Switch } from '@/components/ui/switch'
import {
  Saved,
  SelectionCheck,
  SettingsRow,
  SettingsSection,
  SoundOption,
} from '@/components/ui/settings'
import { animate } from '@/lib/motion'
import { usePage } from '@/components/page'
import { useSettings } from '@/settings-context'
import { useSaved } from './use-saved'
import { waveforms } from './waveforms'

function Wave({
  sound,
  cue,
  playing,
}: {
  sound: Exclude<RecordingSound, 'off'>
  cue: SoundCue
  playing: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!playing) return

    const animations = [...(ref.current?.children ?? [])].map((bar, index) =>
      animate(
        bar,
        [
          { transform: 'scaleY(.35)', opacity: 0.4 },
          { transform: 'scaleY(1)', opacity: 1 },
          { transform: 'scaleY(.6)', opacity: 0.65 },
          { transform: 'scaleY(1)', opacity: 1 },
        ],
        { duration: waveforms[sound][cue].ms, delay: index * 4 },
      ),
    )

    return () => animations.forEach((animation) => animation?.cancel())
  }, [playing, cue, sound])

  return (
    <span ref={ref} aria-hidden="true" className="inline-flex h-5 items-center gap-0.5">
      {waveforms[sound][cue].peaks.map((peak, index) => (
        <i
          key={index}
          className="w-0.5 rounded-full bg-current"
          style={{ height: `${Math.max(10, peak * 100)}%`, opacity: peak ? 1 : 0.35 }}
        />
      ))}
    </span>
  )
}

export function Sound({ sound, pauseMedia }: { sound: RecordingSound; pauseMedia: boolean }) {
  const settings = useSettings()
  const { active } = usePage()
  const [player] = useState(createSoundPlayer)
  const run = useRef(0)
  const [saving, setSaving] = useState(false)
  const [mediaSaving, setMediaSaving] = useState(false)
  const [mediaPending, setMediaPending] = useState<boolean | null>(null)

  const [playing, setPlaying] = useState<{
    sound: RecordingSound
    cue: SoundCue
    run: number
  } | null>(null)

  const saved = useSaved()
  const mediaSaved = useSaved()

  function stop() {
    run.current++
    player.stop()
    setPlaying(null)
  }

  useEffect(() => {
    if (!active) {
      run.current++
      player.stop()
    }
  }, [active, player])

  useEffect(
    () => () => {
      run.current++
      player.dispose()
    },
    [player],
  )

  async function preview(value: RecordingSound) {
    stop()
    if (value === 'off') return

    const current = run.current

    try {
      for (const cue of ['start', 'stop'] satisfies SoundCue[]) {
        if (current !== run.current) return

        setPlaying({ sound: value, cue, run: current })
        await player.play(value, cue)
      }
    } catch {
      if (current === run.current) toast.error('Could not play the recording sound')
    } finally {
      setPlaying((previous) => (previous?.run === current ? null : previous))
    }
  }

  async function choose(value: unknown) {
    const parsed = recordingSound.safeParse(value)

    if (!parsed.success) return

    const next = parsed.data

    if (next !== sound) {
      setSaving(true)

      const reply = await settings.save(
        () => window.openyapApp.saveRecordingSound({ recordingSound: next }),
        'Could not save the recording sound',
      )

      setSaving(false)

      if (!reply.ok) {
        toast.error(reply.error)

        return
      }

      saved.ping()
    }

    void preview(next)
  }

  async function saveMedia(value: boolean) {
    setMediaPending(value)
    setMediaSaving(true)

    const reply = await settings.save(
      () => window.openyapApp.savePauseMedia({ pauseMedia: value }),
      'Could not save the media setting',
    )

    if (reply.ok) mediaSaved.ping()
    else {
      toast.error(reply.error)
    }

    setMediaPending(null)
    setMediaSaving(false)
  }

  return (
    <SettingsSection title="Sound">
      <ItemGroup aria-label="Recording sound">
        <RadioGroup
          aria-label="Recording sound"
          value={sound}
          disabled={saving}
          onValueChange={(v) => {
            void choose(v)
          }}
          className="gap-0"
        >
          {recordingSound.options.map((value) => (
            <div
              key={value}
              data-playing={playing?.sound === value ? playing.cue : undefined}
              className="group/sound flex items-center pr-2 not-first:border-t hover:bg-foreground/3"
            >
              <SoundOption
                value={value}
                aria-label={recordingSoundLabels[value]}
                onClick={() => {
                  if (value === sound) void preview(value)
                }}
              >
                <SelectionCheck checked={value === sound} />
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  {recordingSoundLabels[value]}
                  {value === sound && <Saved visible={saved.visible} />}
                </span>
                {value !== 'off' && (
                  <span
                    className={`flex gap-4.5 group-hover/sound:text-foreground group-data-[playing]/sound:text-foreground ${value === sound ? 'text-foreground' : 'text-muted-foreground/60'}`}
                  >
                    <Wave
                      sound={value}
                      cue="start"
                      playing={playing?.sound === value && playing.cue === 'start'}
                    />
                    <Wave
                      sound={value}
                      cue="stop"
                      playing={playing?.sound === value && playing.cue === 'stop'}
                    />
                  </span>
                )}
              </SoundOption>
              {value !== 'off' && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={
                    playing?.sound === value
                      ? `Stop ${recordingSoundLabels[value]}`
                      : `Play ${recordingSoundLabels[value]}`
                  }
                  onClick={() => {
                    if (playing?.sound === value) stop()
                    else void preview(value)
                  }}
                >
                  {playing?.sound === value ? (
                    <SquareIcon className="size-3 fill-current" />
                  ) : (
                    <PlayIcon className="size-3 fill-current" />
                  )}
                </Button>
              )}
            </div>
          ))}
        </RadioGroup>
      </ItemGroup>
      <div className="mt-4">
        <ItemGroup>
          <SettingsRow
            title="Pause media while recording"
            description="Music and video stop while you record, then continue."
            saved={<Saved visible={mediaSaved.visible} />}
            control={
              <Switch
                aria-label="Pause media while recording"
                checked={mediaPending ?? pauseMedia}
                disabled={mediaSaving}
                onCheckedChange={(v) => {
                  void saveMedia(v)
                }}
              />
            }
          />
        </ItemGroup>
      </div>
    </SettingsSection>
  )
}

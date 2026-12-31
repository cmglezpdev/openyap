import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { audioRetentionDays, audioRetentionPeriods } from '@shared/history'
import type { AudioRetentionDays } from '@shared/history'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { OptionSelect } from '@/components/ui/option-select'
import { Saved, SettingsRow } from '@/components/ui/settings'
import { countOf } from '@/history/format'
import { useSettings } from '@/settings/settings-context'
import { useSaved } from './use-saved'

const forever = 'forever'

const options = [
  { value: forever, label: 'Forever' },
  ...audioRetentionPeriods.map((days) => ({ value: String(days), label: countOf(days, 'day') })),
]

export function AudioRetention({ value }: { value: AudioRetentionDays }) {
  const settings = useSettings()
  const saved = useSaved()
  const trigger = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [shorter, setShorter] = useState<NonNullable<AudioRetentionDays>>(7)

  async function save(days: AudioRetentionDays) {
    const reply = await settings.save(
      () => window.openyapApp.saveAudioRetention({ audioRetentionDays: days }),
      'Could not save the audio retention',
    )

    if (reply.ok) saved.ping()
    else toast.error(reply.error)
  }

  function choose(choice: string) {
    const days = audioRetentionDays.parse(choice === forever ? null : Number(choice))

    if (days === value) return

    if (days !== null && (value === null || days < value)) {
      setShorter(days)
      setConfirming(true)
    } else void save(days)
  }

  return (
    <>
      <SettingsRow
        title="Audio retention"
        description="How long OpenYap keeps recordings. The texts always stay in History."
        saved={<Saved visible={saved.visible} />}
        control={
          <OptionSelect
            triggerRef={trigger}
            label="Audio retention"
            align="end"
            options={options}
            value={String(value ?? forever)}
            onValueChange={choose}
          />
        }
      />
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent finalFocus={trigger}>
          <AlertDialogHeader>
            <AlertDialogTitle>Keep audio for {countOf(shorter, 'day')}?</AlertDialogTitle>
            <AlertDialogDescription>
              OpenYap deletes older recordings now, and new ones when they reach that age. Your
              texts and Analytics do not change. Failed dictations lose their audio too, so you
              cannot retry them. You cannot undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirming(false)
                void save(shorter)
              }}
            >
              Delete old audio
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

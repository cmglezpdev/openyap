import { useState } from 'react'
import { toast } from 'sonner'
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
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ItemGroup } from '@/components/ui/item'
import { Switch } from '@/components/ui/switch'
import { Saved, SettingsJson, SettingsRow, SettingsSection } from '@/components/ui/settings'
import { useSettings } from '@/settings-context'
import { useSaved } from './use-saved'
import { useUpdate } from '@/update-context'

export function About({ telemetry }: { telemetry: boolean }) {
  const settings = useSettings()
  const telemetrySaved = useSaved()
  const [pendingTelemetry, setPendingTelemetry] = useState<boolean | null>(null)
  const [confirmOff, setConfirmOff] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [preview, setPreview] = useState('Loading...')
  const { snapshot, check } = useUpdate()

  const state = snapshot?.state

  const reason =
    state?.kind === 'unsupported'
      ? state.reason === 'development'
        ? 'Updates are off in development builds.'
        : 'Move OpenYap to a writable Applications folder to enable updates.'
      : undefined

  async function saveTelemetry(enabled: boolean) {
    setPendingTelemetry(enabled)

    const reply = await settings.save(
      () => window.openyapApp.saveTelemetry({ enabled }),
      'Could not save the usage setting',
    )

    setPendingTelemetry(null)
    if (reply.ok) telemetrySaved.ping()
    else toast.error(reply.error)
  }

  async function showPreview() {
    setPreview('Loading...')
    setPreviewOpen(true)

    try {
      const reply = await window.openyapApp.getTelemetryPreview()

      if (!reply.ok) throw new Error(reply.error)

      setPreview(
        reply.value.batch.length ? JSON.stringify(reply.value, null, 2) : 'Nothing to send yet.',
      )
    } catch {
      setPreview('Could not load the usage preview.')
    }
  }

  return (
    <SettingsSection title="About">
      <ItemGroup>
        {snapshot && (
          <SettingsRow
            title="Version"
            description={`OpenYap ${snapshot.version}`}
            control={
              <Button
                variant="outline"
                disabled={
                  state?.kind === 'unsupported' ||
                  state?.kind === 'checking' ||
                  state?.kind === 'downloading' ||
                  state?.kind === 'waiting' ||
                  state?.kind === 'installing'
                }
                onClick={check}
              >
                Check for updates
              </Button>
            }
          >
            {reason}
          </SettingsRow>
        )}
        <SettingsRow
          title="Share anonymous usage"
          description="Counts of words, audio time, requests and cost, and which providers and models you use. Never your text or the apps you dictate into. When off, OpenYap still sends one ping a day with its version, to count active installs."
          saved={<Saved visible={telemetrySaved.visible} />}
          control={
            <Switch
              aria-label="Share anonymous usage"
              checked={pendingTelemetry ?? telemetry}
              disabled={pendingTelemetry !== null}
              onCheckedChange={(value) => {
                if (value) void saveTelemetry(true)
                else setConfirmOff(true)
              }}
            />
          }
        >
          <Button
            variant="outline"
            size="xs"
            onClick={() => {
              void showPreview()
            }}
          >
            See what is sent
          </Button>
        </SettingsRow>
      </ItemGroup>
      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn off anonymous usage?</AlertDialogTitle>
            <AlertDialogDescription>
              OpenYap only counts words, audio time, requests and cost per day. Never your text,
              your apps or anything that says who you are. These numbers help more people find
              OpenYap, and OpenYap stays free :)
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                setConfirmOff(false)
                void saveTelemetry(false)
              }}
            >
              Turn off
            </AlertDialogAction>
            <AlertDialogCancel variant="default">Keep sharing</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Anonymous usage preview</DialogTitle>
            <DialogDescription>
              The pending JSON batch. Counts and send time update before the hourly send.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <SettingsJson>{preview}</SettingsJson>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </SettingsSection>
  )
}

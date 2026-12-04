import { useState } from 'react'
import { toast } from 'sonner'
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

export function General({ openAtLogin, telemetry }: { openAtLogin: boolean; telemetry: boolean }) {
  const settings = useSettings()
  const [pending, setPending] = useState<boolean | null>(null)
  const saved = useSaved()
  const telemetrySaved = useSaved()
  const [pendingTelemetry, setPendingTelemetry] = useState<boolean | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [preview, setPreview] = useState('Loading...')

  async function saveOpenAtLogin(value: boolean) {
    setPending(value)

    const reply = await settings.save(
      () => window.openyapApp.saveOpenAtLogin({ openAtLogin: value }),
      'Could not save the login setting',
    )

    setPending(null)
    if (reply.ok) saved.ping()
    else toast.error(reply.error)
  }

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
        reply.value === null
          ? 'Sharing is off, so nothing is sent.'
          : reply.value.batch.length
            ? JSON.stringify(reply.value, null, 2)
            : 'Nothing to send yet.',
      )
    } catch {
      setPreview('Could not load the usage preview.')
    }
  }

  return (
    <SettingsSection title="General">
      <ItemGroup>
        <SettingsRow
          title="Open at login"
          description="Start OpenYap when you log in to your Mac."
          saved={<Saved visible={saved.visible} />}
          control={
            <Switch
              aria-label="Open at login"
              checked={pending ?? openAtLogin}
              disabled={pending !== null}
              onCheckedChange={(value) => {
                void saveOpenAtLogin(value)
              }}
            />
          }
        />
        <SettingsRow
          title="Share anonymous usage"
          description="Counts of words, audio time, requests and cost, and which providers and models you use. Never your text or the apps you dictate into."
          saved={<Saved visible={telemetrySaved.visible} />}
          control={
            <Switch
              aria-label="Share anonymous usage"
              checked={pendingTelemetry ?? telemetry}
              disabled={pendingTelemetry !== null}
              onCheckedChange={(value) => {
                void saveTelemetry(value)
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

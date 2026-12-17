import { useEffect, useId, useState, type ReactElement } from 'react'
import { toast } from 'sonner'
import type { RequestOutput } from '@shared/app-ipc'
import { previewChangelog } from '@shared/update'
import type { ChangelogPreview } from '@shared/update'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  UpdateDownloadLabel,
  UpdateIconButton,
  UpdateLink,
  UpdateNotes,
  UpdateRelease,
  UpdateReleases,
  UpdateSections,
  UpdateStatus,
} from '@/components/ui/update'
import { useUpdate } from '@/updates/update-context'
import { downloadProgress, updateButtonView, updateTooltip } from '@/updates/update-view'

// A CHANGELOG.md date is a day, so it is read and shown in UTC and never moves to the day before.
const releaseDay = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

async function openRelease(version?: string) {
  try {
    const reply = await window.openyapApp.openRelease({ version })

    if (!reply.ok) toast.error(reply.error)
  } catch {
    toast.error('Could not open the link')
  }
}

function Changelog({ preview }: { preview: ChangelogPreview }) {
  const [newest, ...older] = preview.releases

  if (!newest) return null

  if (older.length === 0)
    return (
      <UpdateNotes>
        <UpdateSections sections={newest.sections} />
        {newest.more && (
          <UpdateLink onClick={() => void openRelease(newest.version)}>{newest.more}</UpdateLink>
        )}
      </UpdateNotes>
    )

  return (
    <UpdateNotes>
      <UpdateReleases>
        {preview.releases.map((release) => (
          <UpdateRelease
            key={release.version}
            version={release.version}
            summary={release.summary}
            date={releaseDay.format(new Date(release.date))}
            defaultOpen={release === newest}
          >
            <UpdateSections sections={release.sections} />
            {release.more && (
              <UpdateLink onClick={() => void openRelease(release.version)}>
                {release.more}
              </UpdateLink>
            )}
          </UpdateRelease>
        ))}
      </UpdateReleases>
      {preview.older && <UpdateLink onClick={() => void openRelease()}>{preview.older}</UpdateLink>}
    </UpdateNotes>
  )
}

export function UpdateButton({ onOpenChange }: { onOpenChange(open: boolean): void }) {
  const { snapshot, confirmed, check } = useUpdate()
  const [now, setNow] = useState(Date.now)

  if (!snapshot) return null

  const { state, version } = snapshot
  const view = updateButtonView(state)

  if (view.hidden) return null

  const trigger = (
    <UpdateIconButton
      aria-label={
        view.popover
          ? 'OpenYap updates'
          : view.spinning
            ? 'Checking for updates'
            : 'Check for updates'
      }
      aria-disabled={!view.canCheck}
      spinning={view.spinning}
      dot={view.dot}
      onClick={() => {
        if (view.canCheck) check()
      }}
    />
  )

  if (!view.popover)
    return (
      <Tooltip
        onOpenChange={(open) => {
          if (open) setNow(Date.now())
        }}
      >
        <TooltipTrigger render={trigger} />
        <TooltipContent side="right">
          {updateTooltip(state, version, confirmed, now)}
        </TooltipContent>
      </Tooltip>
    )

  return <UpdatePopover {...snapshot} trigger={trigger} onOpenChange={onOpenChange} />
}

function UpdatePopover({
  state,
  version,
  trigger,
  onOpenChange,
}: RequestOutput<'getUpdate'> & {
  trigger: ReactElement
  onOpenChange(open: boolean): void
}) {
  const { check, install } = useUpdate()
  const [open, setOpen] = useState(false)
  const triggerId = useId()

  useEffect(() => {
    if (!open) return

    onOpenChange(true)

    return () => onOpenChange(false)
  }, [open, onOpenChange])

  const release = 'release' in state ? state.release : null
  const preview = release ? previewChangelog(release.changelog) : null

  const progress =
    state.kind === 'downloading' ? downloadProgress(state.received, state.total) : null

  return (
    <Popover
      triggerId={triggerId}
      open={open}
      onOpenChange={(value, details) => {
        if (details.reason === 'trigger-press') return

        setOpen(value)
      }}
    >
      <PopoverTrigger
        id={triggerId}
        openOnHover
        delay={200}
        closeDelay={250}
        render={trigger}
        onFocus={({ relatedTarget }) => {
          // Closing with Escape hands focus back from the popup, and that must not reopen it.
          if (
            relatedTarget instanceof Element &&
            relatedTarget.closest('[data-slot="popover-content"]')
          )
            return

          setOpen(true)
        }}
      />
      <PopoverContent side="right" align="end" sideOffset={8} initialFocus={false}>
        <PopoverHeader>
          <PopoverTitle>
            {state.kind === 'error'
              ? state.retry === 'download'
                ? 'Couldn’t download the update'
                : 'Couldn’t check for updates'
              : `OpenYap ${release?.version} is available`}
          </PopoverTitle>
          <PopoverDescription>
            {state.kind === 'error'
              ? state.message
              : `You have ${version}${preview?.behind ? ` · ${preview.behind}` : ''}`}
          </PopoverDescription>
        </PopoverHeader>
        {state.kind === 'available' && preview && <Changelog preview={preview} />}
        {progress && (
          <>
            <Progress aria-label="Update download" value={progress.value} />
            <UpdateDownloadLabel announcement={progress.announcement}>
              <span>Downloading</span>
              {progress.text && <span>{progress.text}</span>}
            </UpdateDownloadLabel>
          </>
        )}
        {state.kind === 'waiting' && (
          <UpdateStatus>
            {state.stage === 'install'
              ? 'OpenYap restarts when your dictation finishes.'
              : 'OpenYap downloads the update when your dictation finishes.'}
          </UpdateStatus>
        )}
        {state.kind === 'installing' ? (
          <UpdateStatus>Restarting OpenYap…</UpdateStatus>
        ) : state.kind === 'error' ? (
          <Button variant="outline" onClick={state.retry === 'check' ? check : install}>
            Try again
          </Button>
        ) : (
          <Button disabled={state.kind !== 'available'} onClick={install}>
            Update and restart
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}

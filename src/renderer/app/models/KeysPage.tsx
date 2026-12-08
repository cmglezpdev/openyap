import { useState } from 'react'
import { KeyRound, Plus } from 'lucide-react'
import { toast } from 'sonner'
import type { SettingsView } from '@shared/app-ipc'
import { Collapse } from '@/components/motion'
import { PageActions } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { ItemGroup } from '@/components/ui/item'
import { useFlip } from '@/lib/motion'
import { useSettings } from '@/settings/settings-context'
import { KeyForm } from './KeyForm'
import { KeyRow } from './KeyRow'
import { useRole } from './use-role'

function Keys({ settings }: { settings: SettingsView }) {
  const { keys } = settings
  const [adding, setAdding] = useState(false)
  const flip = useFlip<HTMLDivElement>(keys.map((key) => key.ref).join())

  const roleOf = {
    transcription: useRole('transcription', settings),
    cleanup: useRole('cleanup', settings),
  }

  const add = (
    <Button aria-expanded={adding} onClick={() => setAdding(!adding)}>
      <Plus data-icon="inline-start" />
      Add key
    </Button>
  )

  return (
    <>
      <PageActions>{add}</PageActions>
      <Collapse open={adding} className="pb-3.5">
        <Card role="region" aria-label="New key" size="sm">
          <CardContent>
            <KeyForm
              wide
              onCancel={() => setAdding(false)}
              onAdded={(key) => {
                setAdding(false)
                toast.success(`${key.name} added`)
              }}
            />
          </CardContent>
        </Card>
      </Collapse>
      {keys.length ? (
        <ItemGroup ref={flip} className="relative">
          {keys.map((key) => (
            <KeyRow key={key.ref} target={key} settings={settings} roleOf={roleOf} />
          ))}
        </ItemGroup>
      ) : (
        !adding && (
          <Empty className="min-h-75">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <KeyRound />
              </EmptyMedia>
              <EmptyTitle>No API keys yet</EmptyTitle>
              <EmptyDescription>
                One key from Vercel AI Gateway or OpenRouter is enough for speech to text and
                cleanup.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setAdding(true)}>
                <Plus data-icon="inline-start" />
                Add your first key
              </Button>
            </EmptyContent>
          </Empty>
        )
      )}
    </>
  )
}

export function KeysPage() {
  const { settings } = useSettings()

  return settings && <Keys settings={settings} />
}

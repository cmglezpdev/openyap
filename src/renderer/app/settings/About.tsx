import { Button } from '@/components/ui/button'
import { ItemGroup } from '@/components/ui/item'
import { SettingsRow, SettingsSection } from '@/components/ui/settings'
import { useUpdate } from '@/update-context'

export function About() {
  const { snapshot, check } = useUpdate()

  if (!snapshot) return null

  const { state, version } = snapshot

  const reason =
    state.kind === 'unsupported'
      ? state.reason === 'development'
        ? 'Updates are off in development builds.'
        : 'Move OpenYap to a writable Applications folder to enable updates.'
      : undefined

  return (
    <SettingsSection title="About">
      <ItemGroup>
        <SettingsRow
          title="Version"
          description={`OpenYap ${version}`}
          control={
            <Button
              variant="outline"
              disabled={
                state.kind === 'unsupported' ||
                state.kind === 'checking' ||
                state.kind === 'downloading' ||
                state.kind === 'waiting' ||
                state.kind === 'installing'
              }
              onClick={check}
            >
              Check for updates
            </Button>
          }
        >
          {reason}
        </SettingsRow>
      </ItemGroup>
    </SettingsSection>
  )
}

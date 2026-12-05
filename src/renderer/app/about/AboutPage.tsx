import type { ComponentType, SVGAttributes } from 'react'
import { Bug, Code, Globe, Mail, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import type { AboutLink } from '@shared/app-ipc'
import type { UpdateState } from '@shared/update'
import {
  AboutContent,
  AboutFooter,
  AboutGroup,
  AboutHero,
  AboutLinkRow,
  GitHubIcon,
  LinkedInIcon,
  XIcon,
} from '@/components/ui/about'
import { Button } from '@/components/ui/button'
import { useUpdate } from '@/updates/update-context'
import { versionLine } from './version'

const links = [
  { id: 'source', label: 'Source code', Icon: Code, group: 'OpenYap' },
  { id: 'website', label: 'Website', Icon: Globe, group: 'OpenYap' },
  { id: 'issues', label: 'Report a bug', Icon: Bug, group: 'OpenYap' },
  { id: 'github', label: 'GitHub', Icon: GitHubIcon, group: 'Author' },
  { id: 'linkedin', label: 'LinkedIn', Icon: LinkedInIcon, group: 'Author' },
  { id: 'x', label: 'X', Icon: XIcon, group: 'Author' },
  { id: 'portfolio', label: 'Portfolio', Icon: UserRound, group: 'Author' },
  { id: 'email', label: 'Email', Icon: Mail, group: 'Author' },
] satisfies {
  id: AboutLink
  label: string
  Icon: ComponentType<SVGAttributes<SVGSVGElement>>
  group: 'OpenYap' | 'Author'
}[]

async function openLink(link: AboutLink) {
  try {
    const reply = await window.openyapApp.openLink({ link })

    if (!reply.ok) toast.error(reply.error)
  } catch {
    toast.error('Could not open the link')
  }
}

function updateStatus(state: UpdateState | undefined) {
  if (!state) return 'Loading update status…'

  switch (state.kind) {
    case 'idle':
      return state.checkedAt === null ? 'Not checked for updates yet' : 'OpenYap is up to date'
    case 'unsupported':
      return 'Updates unavailable'
    case 'checking':
      return 'Checking for updates…'
    case 'available':
      return `OpenYap ${state.release.version} is available`
    case 'downloading':
      return 'Downloading update…'
    case 'waiting':
      return 'Waiting for dictation to finish…'
    case 'installing':
      return 'Installing update…'
    case 'error':
      return state.message

    default: {
      const exhaustive: never = state

      return exhaustive
    }
  }
}

export function AboutPage() {
  const { snapshot, check } = useUpdate()
  const state = snapshot?.state

  const reason =
    state?.kind === 'unsupported'
      ? state.reason === 'development'
        ? 'Updates are off in development builds.'
        : 'Move OpenYap to a writable Applications folder to enable updates.'
      : undefined

  return (
    <AboutContent>
      <AboutHero
        version={snapshot ? versionLine(snapshot.version) : 'Loading version…'}
        status={updateStatus(state)}
        current={state?.kind === 'idle' && state.checkedAt !== null}
        reason={reason}
        action={
          <Button
            variant="outline"
            size="xs"
            disabled={
              !snapshot ||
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
      />
      {(['OpenYap', 'Author'] as const).map((group) => (
        <AboutGroup key={group} title={group}>
          {links
            .filter((link) => link.group === group)
            .map(({ id, label, Icon }) => (
              <AboutLinkRow key={id} label={label} Icon={Icon} onClick={() => void openLink(id)} />
            ))}
        </AboutGroup>
      ))}
      <AboutFooter onLicense={() => void openLink('license')} />
    </AboutContent>
  )
}

import type { UpdateState } from '@shared/update'

export function updateButtonView(state: UpdateState): {
  hidden: boolean
  spinning: boolean
  dot: 'error' | 'update' | null
  canCheck: boolean
  popover: boolean
} {
  return {
    hidden: state.kind === 'unsupported',
    spinning: state.kind === 'checking' || state.kind === 'installing',
    dot: state.kind === 'error' ? 'error' : 'release' in state ? 'update' : null,
    canCheck: state.kind === 'idle' || state.kind === 'available' || state.kind === 'error',
    popover: 'release' in state || state.kind === 'error',
  }
}

export function updateTooltip(
  state: UpdateState,
  version: string,
  confirmed: boolean,
  now: number,
) {
  if (state.kind === 'idle') {
    if (confirmed) return `OpenYap is up to date · ${version}`
    if (state.checkedAt === null) return 'Check for updates · Not checked yet'

    const minutes = Math.max(0, Math.floor((now - state.checkedAt) / 60_000))

    const ago =
      minutes < 1
        ? 'just now'
        : minutes < 60
          ? `${minutes} min ago`
          : `${Math.floor(minutes / 60)} hr ago`

    return `Check for updates · Checked ${ago}`
  }

  return state.kind === 'checking' ? 'Checking for updates…' : 'Check for updates'
}

export function downloadProgress(received: number, total: number) {
  if (total <= 0) return { value: null, text: null, announcement: null }

  const value = Math.min(100, (received / total) * 100)

  return {
    value,
    text: `${(received / 1_000_000).toFixed(0)} of ${(total / 1_000_000).toFixed(0)} MB`,
    // A screen reader hears each quarter, not every chunk.
    announcement: `Downloaded ${Math.floor(value / 25) * 25}%`,
  }
}

export function shouldCloseSidebarPeek({
  pointerInside,
  popoverOpen,
  focusVisible,
}: {
  pointerInside: boolean
  popoverOpen: boolean
  focusVisible: boolean
}) {
  return !pointerInside && !popoverOpen && !focusVisible
}

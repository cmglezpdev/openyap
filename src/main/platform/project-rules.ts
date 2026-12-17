import { matchProject } from '@shared/project-rules'
import type { ProjectRule } from '@shared/project-rules'

type Window = { windowTitle: string | null; documentUrl: string | null }

function editor({ windowTitle }: Window): string | null {
  const parts = windowTitle?.split(' — ')

  if (!parts || parts.length < 2) return null

  const tail = parts.at(-1)

  const project = (tail === 'Visual Studio Code' || tail === 'Cursor' ? parts.at(-2) : tail)
    ?.replace(/ \[.*\]$/, '')
    .trim()

  return project || null
}

function terminal({ windowTitle, documentUrl }: Window): string | null {
  if (documentUrl && URL.canParse(documentUrl)) {
    const url = new URL(documentUrl)

    if (url.protocol === 'file:') {
      try {
        return decodeURIComponent(url.pathname).replace(/\/$/, '').split('/').at(-1) || null
      } catch {
        return null
      }
    }
  }

  const name = windowTitle?.split(' — ')[0]?.trim().split('/').at(-1)

  return !name || /^(Terminal|~|-?(zsh|bash|fish|sh|tmux))$/.test(name) ? null : name
}

const rules = new Map<string, (window: Window) => string | null>([
  ['com.microsoft.VSCode', editor],
  ['com.todesktop.230313mzl4w4u92', editor],
  ['com.apple.Terminal', terminal],
])

export function projectFor(
  bundleId: string,
  window: Window,
  custom: readonly ProjectRule[] = [],
): string | null {
  if (window.windowTitle !== null) {
    for (const rule of custom) {
      if (rule.bundleId.toLowerCase() !== bundleId.toLowerCase()) continue

      const project = matchProject(rule.pattern, window.windowTitle)?.trim()

      if (project) return project
    }
  }

  return rules.get(bundleId)?.(window) ?? null
}

type Window = { windowTitle: string | null; documentUrl: string | null }

function editor({ windowTitle }: Window): string | null {
  const parts = windowTitle?.split(' — ')
  if (!parts || parts.length < 2) return null
  const project = parts.at(-1)?.replace(/ \[.*\]$/, '').trim()
  return project || null
}
function terminal({ windowTitle, documentUrl }: Window): string | null {
  if (documentUrl?.startsWith('file://')) {
    const path = decodeURIComponent(new URL(documentUrl).pathname).replace(/\/$/, '')
    return path.split('/').at(-1) || null
  }
  return windowTitle?.split(' — ')[0]?.trim().split('/').at(-1) || null
}
const rules: Readonly<Record<string, (window: Window) => string | null>> = {
  'com.microsoft.VSCode': editor,
  'com.todesktop.230313mzl4w4u92': editor,
  'com.apple.Terminal': terminal,
}
export function projectFor(bundleId: string, window: Window): string | null {
  return rules[bundleId]?.(window) ?? null
}

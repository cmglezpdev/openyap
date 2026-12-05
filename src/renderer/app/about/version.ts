const buildDate = new Date(__BUILD_DATE__).toLocaleDateString('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

export function versionLine(version: string) {
  return `Version ${version} · ${buildDate}`
}

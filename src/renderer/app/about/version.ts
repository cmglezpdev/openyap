import { calendarDateFormat } from '@shared/lib/format'

const buildDate = calendarDateFormat({ month: 'short', day: 'numeric', year: 'numeric' })(
  new Date(__BUILD_DATE__),
)

export function versionLine(version: string) {
  return `Version ${version} · ${buildDate}`
}

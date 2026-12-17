// Every date and number on screen is written in this locale. Formats are Intl options, not patterns
// such as 'MMM d, yyyy', so a new locale also brings its own order and separators.
export const locale = 'en-US'

/** A date in the user's time zone, such as when a dictation or a request happened. */
export function dateFormat(options: Intl.DateTimeFormatOptions) {
  const formatter = new Intl.DateTimeFormat(locale, options)

  return (at: Date | number): string => formatter.format(at)
}

/**
 * A calendar day stored as midnight UTC, such as a build or a release date. It is shown in UTC, so
 * it never moves to the day before west of Greenwich.
 */
export const calendarDateFormat = (options: Intl.DateTimeFormatOptions) =>
  dateFormat({ ...options, timeZone: 'UTC' })

export function numberFormat(options?: Intl.NumberFormatOptions) {
  const formatter = new Intl.NumberFormat(locale, options)

  return (value: number): string => formatter.format(value)
}

const dayOptions = { month: 'short', day: 'numeric', year: 'numeric' } as const

/** Dec 17, 2026 */
export const day = dateFormat(dayOptions)
/** Dec 17 */
export const shortDay = dateFormat({ month: 'short', day: 'numeric' })
/** 3:05 PM */
export const time = dateFormat({ hour: 'numeric', minute: '2-digit' })

/** Dec 17, 2026, 3:05:09 PM */
export const exactTime = dateFormat({
  ...dayOptions,
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
})

/** 1,234 */
export const integer = numberFormat({ maximumFractionDigits: 0 })
/** 1.2K */
export const compact = numberFormat({ notation: 'compact', maximumFractionDigits: 1 })

/** 1,234.50 with `digits` 2. */
export const fixed = (value: number, digits: number): string =>
  value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })

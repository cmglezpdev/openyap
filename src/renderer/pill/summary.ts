import { fixed, integer, numberFormat } from '@shared/lib/format'

// Short forms keep the notch summary narrow: cents under a dollar, K and M from ten thousand words.

const cents = numberFormat({ maximumSignificantDigits: 2 })
const thousands = numberFormat({ notation: 'compact', maximumSignificantDigits: 3 })

export function costText(usd: number): string {
  const shown = cents(usd * 100)

  return usd >= 1 || shown === '100' ? `$${fixed(usd, 2)}` : `${shown}¢`
}

export function wordsText(words: number): string {
  const count = words < 10_000 ? integer(words) : thousands(words)

  return `${count} ${words === 1 ? 'word' : 'words'}`
}

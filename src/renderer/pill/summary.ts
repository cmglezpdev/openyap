// Short forms keep the notch summary narrow: cents under a dollar, K and M from a thousand words.

const cents = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 2 })

const dollars = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const thousands = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumSignificantDigits: 3,
})

export function costText(usd: number): string {
  const shown = cents.format(usd * 100)

  return usd >= 1 || shown === '100' ? `$${dollars.format(usd)}` : `${shown}¢`
}

export function wordsText(words: number): string {
  const count = words < 1000 ? String(words) : thousands.format(words)

  return `${count} ${words === 1 ? 'word' : 'words'}`
}

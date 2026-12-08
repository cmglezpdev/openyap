const fixed = (value: number, digits: number): string =>
  value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export function money(value: number): string {
  if (value === 0) return '$0.00'
  if (value >= 1) return `$${fixed(value, 2)}`
  if (value >= 0.001) return `$${fixed(value, 4)}`

  return `$${fixed(value, Math.min(8, 1 - Math.floor(Math.log10(value))))}`
}

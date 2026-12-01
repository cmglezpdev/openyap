export const number = (value: number | null) =>
  value === null ? 'Unknown' : value.toLocaleString(undefined, { maximumFractionDigits: 1 })

export const money = (value: number | null) => (value === null ? 'Unknown' : `$${value.toFixed(6)}`)

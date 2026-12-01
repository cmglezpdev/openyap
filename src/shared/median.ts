export function median(values: readonly number[]): number | null {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const upper = sorted[middle]

  if (upper === undefined) return null

  return sorted.length % 2 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2
}

export type DiffPart = { kind: 'same' | 'removed' | 'added'; text: string }
export type WordDiff = { kind: 'diff'; parts: DiffPart[] } | { kind: 'plain'; text: string }

export function wordDiff(raw: string, clean: string): WordDiff {
  if (raw.length + clean.length > 100_000) return { kind: 'plain', text: raw }

  const before = raw.match(/\s+|\S+/gu) ?? []
  const after = clean.match(/\s+|\S+/gu) ?? []

  if (before.length * after.length > 6_000_000) return { kind: 'plain', text: raw }

  const width = after.length + 1
  const lengths = new Uint32Array((before.length + 1) * width)

  for (let i = before.length - 1; i >= 0; i--)
    for (let j = after.length - 1; j >= 0; j--)
      lengths[i * width + j] =
        before[i] === after[j]
          ? (lengths[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(lengths[(i + 1) * width + j] ?? 0, lengths[i * width + j + 1] ?? 0)
  const parts: DiffPart[] = []
  let i = 0
  let j = 0

  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      parts.push({ kind: 'same', text: before[i++] ?? '' })
      j++
    } else if (
      i < before.length &&
      (j === after.length ||
        (lengths[(i + 1) * width + j] ?? 0) >= (lengths[i * width + j + 1] ?? 0))
    ) {
      parts.push({ kind: 'removed', text: before[i++] ?? '' })
    } else parts.push({ kind: 'added', text: after[j++] ?? '' })
  }

  return { kind: 'diff', parts }
}

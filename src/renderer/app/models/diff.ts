export type DiffPart = { kind: 'same' | 'touch' | 'cut' | 'add'; text: string } | { kind: 'break' }

const normal = (word: string) =>
  word
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '') || word

const cellLimit = 4_000_000

/**
 * The words of `after`, with the words of `before` that it dropped. A word that changed only its case,
 * accents or punctuation is a touch. Runs of the same kind are joined.
 */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = before.match(/\n|\S+/gu) ?? []
  const b = after.match(/\n|\S+/gu) ?? []

  if (a.length * b.length > cellLimit) return [{ kind: 'same', text: after }]

  const x = a.map(normal)
  const y = b.map(normal)
  const width = b.length + 1
  const lengths = new Uint16Array((a.length + 1) * width)
  const common = (i: number, j: number) => lengths[i * width + j] ?? 0

  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i * width + j] =
        x[i] === y[j] ? common(i + 1, j + 1) + 1 : Math.max(common(i + 1, j), common(i, j + 1))

  const parts: DiffPart[] = []

  const push = (kind: 'same' | 'touch' | 'cut' | 'add', text: string) => {
    const last = parts.at(-1)

    if (text === '\n') {
      if (kind !== 'cut') parts.push({ kind: 'break' })
    } else if (last?.kind === kind && kind !== 'touch') last.text += ` ${text}`
    else parts.push({ kind, text })
  }

  let i = 0
  let j = 0

  while (i < a.length || j < b.length) {
    const left = a[i]
    const right = b[j]

    if (left !== undefined && right !== undefined && x[i] === y[j]) {
      push(left === right ? 'same' : 'touch', right)
      i++
      j++
    } else if (
      left !== undefined &&
      (right === undefined || common(i + 1, j) >= common(i, j + 1))
    ) {
      push('cut', left)
      i++
    } else if (right !== undefined) {
      push('add', right)
      j++
    }
  }

  return parts
}

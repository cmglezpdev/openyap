export const WORD_LIMIT = 1000
export const CHARACTER_LIMIT = 100
export type Order = 'new' | 'az'

export const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase()

export const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()

export const normalizeWord = (text: string) => text.trim().replaceAll(/\s+/g, ' ')
export const isList = (text: string) => /[\n\r,;\t]/.test(text.trim())

export const parseWords = (text: string) =>
  text
    .split(/[\n\r,;\t]+/)
    .map(normalizeWord)
    .filter(Boolean)

export function wordProblem(word: string): string {
  if (!word.trim()) return 'Enter a word'
  if (word.length > CHARACTER_LIMIT) return 'Keep each entry to 100 characters or fewer'

  return ''
}

export function addWords(words: readonly string[], text: string) {
  const entries = parseWords(text)
  const seen = new Set(words.map(fold))
  const added: string[] = []
  let duplicates = 0
  let tooLong = 0
  let overLimit = 0

  for (const word of entries) {
    if (wordProblem(word)) tooLong++
    else if (seen.has(fold(word))) duplicates++
    else if (words.length + added.length >= WORD_LIMIT) overLimit++
    else {
      seen.add(fold(word))
      added.push(word)
    }
  }

  const skipped = [
    duplicates && `${duplicates} already there`,
    tooLong && `${tooLong} too long`,
    overLimit && `${overLimit} over the limit of 1000`,
  ].filter(Boolean)

  const message = added.length
    ? `Added ${added.length} word${added.length === 1 ? '' : 's'}${skipped.length ? `, ${skipped.join(', ')}` : ''}`
    : !entries.length
      ? 'Enter a word'
      : skipped.join(', ')

  return { words: [...words, ...added], added, message }
}

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

export function sortWords(words: readonly string[], order: Order, query = '') {
  const sorted = order === 'az' ? [...words].sort(collator.compare) : [...words].reverse()
  const needle = plain(query)

  if (!needle) return sorted

  return [
    ...sorted.filter((word) => plain(word).includes(needle)),
    ...sorted.filter((word) => !plain(word).includes(needle)),
  ]
}

export function renameWord(words: readonly string[], from: string, text: string) {
  const word = normalizeWord(text)
  const error = wordProblem(word)
  const existing = words.find((item) => item !== from && fold(item) === fold(word))

  if (error || existing)
    return { ok: false, error: error || `${existing} is already here` } as const

  return { ok: true, words: words.map((item) => (item === from ? word : item)), word } as const
}

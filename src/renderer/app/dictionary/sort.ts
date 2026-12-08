import type { DictionarySection } from '@shared/dictionary/dictionary'

export type Order = 'new' | 'az'

/** A text without accents or capitals, so a search finds "Güines" from "guines". */
export const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()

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

export function sortSections(sections: readonly DictionarySection[], order: Order, query = '') {
  const needle = plain(query)

  return sections
    .filter((section) => !needle || section.words.some((word) => plain(word).includes(needle)))
    .map((section) => ({ ...section, words: sortWords(section.words, order, query) }))
}

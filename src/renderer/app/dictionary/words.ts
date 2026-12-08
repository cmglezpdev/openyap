import {
  dictionaryLimits,
  dictionaryMessages,
  dictionaryWords,
  generalSectionId,
} from '@shared/dictionary'
import type { DictionarySection } from '@shared/dictionary'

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
  if (!word.trim()) return dictionaryMessages.emptyWord
  if (word.length > dictionaryLimits.wordLength) return dictionaryMessages.longWord

  return ''
}

export function addWords(
  sections: readonly DictionarySection[],
  text: string,
  sectionId = generalSectionId,
) {
  const words = dictionaryWords(sections)

  const destination = sections.some((section) => section.id === sectionId)
    ? sectionId
    : generalSectionId

  const entries = parseWords(text)
  const seen = new Set(words.map(fold))
  const added: string[] = []
  let duplicates = 0
  let tooLong = 0
  let overLimit = 0

  for (const word of entries) {
    if (wordProblem(word)) tooLong++
    else if (seen.has(fold(word))) duplicates++
    else if (words.length + added.length >= dictionaryLimits.words) overLimit++
    else {
      seen.add(fold(word))
      added.push(word)
    }
  }

  const skipped = [
    duplicates && `${duplicates} already there`,
    tooLong && `${tooLong} too long`,
    overLimit && `${overLimit} over the limit of ${dictionaryLimits.words}`,
  ].filter(Boolean)

  const message = added.length
    ? `Added ${added.length} word${added.length === 1 ? '' : 's'}${skipped.length ? `, ${skipped.join(', ')}` : ''}`
    : !entries.length
      ? 'Enter a word'
      : skipped.join(', ')

  return {
    words: sections.map((section) =>
      section.id === destination ? { ...section, words: [...section.words, ...added] } : section,
    ),
    added,
    message,
  }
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

export function sortSections(sections: readonly DictionarySection[], order: Order, query = '') {
  const needle = plain(query)

  return sections
    .filter((section) => !needle || section.words.some((word) => plain(word).includes(needle)))
    .map((section) => ({ ...section, words: sortWords(section.words, order, query) }))
}

export function renameWord(sections: readonly DictionarySection[], from: string, text: string) {
  const words = dictionaryWords(sections)
  const word = normalizeWord(text)
  const error = wordProblem(word)
  const existing = words.find((item) => item !== from && fold(item) === fold(word))

  if (error || existing)
    return { ok: false, error: error || `${existing} is already here` } as const

  return {
    ok: true,
    words: sections.map((section) => ({
      ...section,
      words: section.words.map((item) => (item === from ? word : item)),
    })),
    word,
  } as const
}

export function removeWords(sections: readonly DictionarySection[], gone: readonly string[]) {
  return sections.map((section) => ({
    ...section,
    words: section.words.filter((word) => !gone.includes(word)),
  }))
}

export function moveWords(
  sections: readonly DictionarySection[],
  words: readonly string[],
  toSectionId: string,
): DictionarySection[] {
  if (!sections.some((section) => section.id === toSectionId)) return [...sections]

  const moving = sections.flatMap((section) =>
    section.id === toSectionId ? [] : section.words.filter((word) => words.includes(word)),
  )

  if (!moving.length) return [...sections]

  return removeWords(sections, moving).map((section) =>
    section.id === toSectionId ? { ...section, words: [...section.words, ...moving] } : section,
  )
}

export function moveSection(
  sections: readonly DictionarySection[],
  sectionId: string,
  toIndex: number,
): DictionarySection[] {
  const fromIndex = sections.findIndex((section) => section.id === sectionId)
  const destination = Math.max(0, Math.min(toIndex, sections.length - 1))
  const next = [...sections]

  if (fromIndex < 0 || fromIndex === destination) return next

  const [section] = next.splice(fromIndex, 1)

  if (section) next.splice(destination, 0, section)

  return next
}

export function restoreWords(
  sections: readonly DictionarySection[],
  positions: { sectionId: string; word: string; index: number }[],
) {
  const next = sections.map((section) => ({ ...section, words: [...section.words] }))

  for (const { sectionId, word, index } of positions) {
    const section = next.find((item) => item.id === sectionId)
    const words = dictionaryWords(next)

    if (
      section &&
      words.length < dictionaryLimits.words &&
      !words.some((item) => fold(item) === fold(word))
    )
      section.words.splice(Math.min(index, section.words.length), 0, word)
  }

  return next
}

export function undoMove(
  sections: readonly DictionarySection[],
  positions: { sectionId: string; word: string; index: number }[],
  toSectionId: string,
) {
  const destination = sections.find((section) => section.id === toSectionId)

  const back = positions.filter(
    ({ sectionId, word }) =>
      destination?.words.includes(word) && sections.some((section) => section.id === sectionId),
  )

  return restoreWords(
    removeWords(
      sections,
      back.map(({ word }) => word),
    ),
    back,
  )
}

export function restoreSection(
  sections: readonly DictionarySection[],
  section: DictionarySection,
  index: number,
) {
  if (sections.some((item) => item.id === section.id)) return [...sections]

  const next = [...sections]
  const taken = new Set(sections.map((item) => item.name.toLocaleLowerCase()))
  let name = section.name

  for (let copy = 2; taken.has(name.toLocaleLowerCase()); copy++)
    name = `${section.name.slice(0, dictionaryLimits.sectionNameLength - ` ${copy}`.length).trimEnd()} ${copy}`

  next.splice(Math.min(index, next.length), 0, { ...section, name, words: [] })

  return restoreWords(
    next,
    section.words.map((word, at) => ({ sectionId: section.id, word, index: at })),
  )
}

export function moveSectionToGeneral(sections: readonly DictionarySection[], sectionId: string) {
  const section = sections.find((item) => item.id === sectionId)

  if (!section || sectionId === generalSectionId) return [...sections]

  return moveWords(sections, section.words, generalSectionId).filter(
    (item) => item.id !== sectionId,
  )
}

export function undoSectionMove(
  sections: readonly DictionarySection[],
  section: DictionarySection,
  index: number,
) {
  return undoMove(
    restoreSection(sections, { ...section, words: [] }, index),
    section.words.map((word, at) => ({ sectionId: section.id, word, index: at })),
    generalSectionId,
  )
}

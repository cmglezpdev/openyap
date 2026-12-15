import { dictionaryErrors } from './errors'
import { dictionaryLimits } from './limits'
import { fold, normalizeWord, parseWords, wordProblem } from './words'

export const generalSectionId = 'general'
export const generalSectionName = 'General'

export type DictionarySection = { id: string; name: string; words: string[] }

declare const checked: unique symbol

/**
 * Sections that a dictionary schema accepted. Only `schema.ts` makes this type, so a dictionary
 * starts from a saved file or from a checked edit, and changes only through its methods.
 */
export type CheckedSections = DictionarySection[] & { readonly [checked]: true }

/** Where a word sat, so a deletion or a move can be undone. */
export type WordPosition = { sectionId: string; word: string; index: number }

const lower = (name: string) => name.toLocaleLowerCase()

function sectionNameProblem(name: string): string {
  if (!name.trim()) return dictionaryErrors.emptySectionName
  if (name.trim().length > dictionaryLimits.sectionNameLength)
    return dictionaryErrors.longSectionName

  return ''
}

/**
 * The words the cleanup model must spell exactly, grouped in sections. General always exists and
 * keeps its name. A word appears once in the whole dictionary, whatever its capitalization.
 *
 * Every edit returns a new dictionary. An edit that adds words keeps those rules by leaving out
 * what breaks them. `problem` names the rule that a dictionary from somewhere else breaks.
 */
export class Dictionary {
  private constructor(readonly sections: readonly DictionarySection[]) {}

  static of(sections: CheckedSections): Dictionary {
    return new Dictionary(sections)
  }

  get words(): string[] {
    return this.sections.flatMap((section) => section.words)
  }

  /** The first rule these sections break, or an empty text. A save refuses a dictionary with one. */
  problem(): string {
    for (const section of this.sections) {
      const problem =
        sectionNameProblem(section.name) ||
        section.words.map((word) => wordProblem(word.trim())).find(Boolean)

      if (problem) return problem
    }

    const ids = this.sections.map((section) => section.id)
    const names = this.sections.map((section) => lower(section.name.trim()))
    const general = this.sections.find((section) => section.id === generalSectionId)

    if (this.words.length > dictionaryLimits.words) return dictionaryErrors.full
    if (new Set(ids).size !== ids.length) return dictionaryErrors.sectionIdTaken
    if (new Set(names).size !== names.length) return dictionaryErrors.sectionNameTaken
    if (!general) return dictionaryErrors.generalMissing
    if (general.name.trim() !== generalSectionName) return dictionaryErrors.generalRenamed

    return ''
  }

  /** The same dictionary, where a word that repeats keeps its first spelling. */
  withoutRepeats(): Dictionary {
    const seen = new Set<string>()

    return this.map((section) => ({
      ...section,
      words: section.words.filter((word) => {
        if (seen.has(fold(word))) return false

        seen.add(fold(word))

        return true
      }),
    }))
  }

  /** Where each of these words sits now. */
  positions(words: readonly string[]): WordPosition[] {
    return this.sections.flatMap((section) =>
      section.words.flatMap((word, index) =>
        words.includes(word) ? [{ sectionId: section.id, word, index }] : [],
      ),
    )
  }

  /** Adds the words of a text, one or a pasted list, and says what it left out. */
  add(
    text: string,
    sectionId = generalSectionId,
  ): { dictionary: Dictionary; added: string[]; message: string } {
    const words = this.words
    const destination = this.has(sectionId) ? sectionId : generalSectionId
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
        ? dictionaryErrors.emptyWord
        : skipped.join(', ')

    return {
      dictionary: this.map((section) =>
        section.id === destination ? { ...section, words: [...section.words, ...added] } : section,
      ),
      added,
      message,
    }
  }

  rename(
    from: string,
    text: string,
  ): { ok: true; dictionary: Dictionary; word: string } | { ok: false; error: string } {
    const word = normalizeWord(text)
    const error = wordProblem(word)
    const existing = this.words.find((item) => item !== from && fold(item) === fold(word))

    if (error || existing)
      return { ok: false, error: error || dictionaryErrors.wordTaken(existing ?? word) }

    return {
      ok: true,
      dictionary: this.map((section) => ({
        ...section,
        words: section.words.map((item) => (item === from ? word : item)),
      })),
      word,
    }
  }

  remove(gone: readonly string[]): Dictionary {
    return this.map((section) => ({
      ...section,
      words: section.words.filter((word) => !gone.includes(word)),
    }))
  }

  /** Moves words to the end of a section, in the order they have now. */
  move(words: readonly string[], toSectionId: string): Dictionary {
    if (!this.has(toSectionId)) return this

    const moving = this.sections.flatMap((section) =>
      section.id === toSectionId ? [] : section.words.filter((word) => words.includes(word)),
    )

    if (!moving.length) return this

    return this.remove(moving).map((section) =>
      section.id === toSectionId ? { ...section, words: [...section.words, ...moving] } : section,
    )
  }

  /**
   * Puts words back where they sat, or at the end of General when their section is gone. It skips
   * one that is back already or that no longer fits.
   */
  restore(positions: readonly WordPosition[]): Dictionary {
    const next = this.sections.map((section) => ({ ...section, words: [...section.words] }))

    for (const { sectionId, word, index } of positions) {
      const section = next.find((item) => item.id === sectionId)
      const destination = section ?? next.find((item) => item.id === generalSectionId)
      const words = next.flatMap((item) => item.words)

      if (
        destination &&
        words.length < dictionaryLimits.words &&
        !words.some((item) => fold(item) === fold(word))
      )
        destination.words.splice(section ? index : destination.words.length, 0, word)
    }

    return new Dictionary(next)
  }

  /** Takes back a move. A word that left the destination since, or whose section is gone, stays. */
  undoMove(positions: readonly WordPosition[], toSectionId: string): Dictionary {
    const destination = this.sections.find((section) => section.id === toSectionId)

    const back = positions.filter(
      ({ sectionId, word }) => destination?.words.includes(word) && this.has(sectionId),
    )

    return this.remove(back.map(({ word }) => word)).restore(back)
  }

  /** Adds an empty section at the end. `problem` tells whether its name is allowed. */
  addSection(id: string, name: string): Dictionary {
    return new Dictionary([...this.sections, { id, name, words: [] }])
  }

  /** Renames a section. `problem` tells whether its name is allowed. */
  renameSection(id: string, name: string): Dictionary {
    return this.map((section) => (section.id === id ? { ...section, name } : section))
  }

  moveSection(sectionId: string, toIndex: number): Dictionary {
    const fromIndex = this.sections.findIndex((section) => section.id === sectionId)
    const destination = Math.max(0, Math.min(toIndex, this.sections.length - 1))

    if (fromIndex < 0 || fromIndex === destination) return this

    const next = [...this.sections]
    const [section] = next.splice(fromIndex, 1)

    if (section) next.splice(destination, 0, section)

    return new Dictionary(next)
  }

  /** Deletes a section with its words. */
  removeSection(sectionId: string): Dictionary {
    return new Dictionary(this.sections.filter((section) => section.id !== sectionId))
  }

  /** Deletes a section and keeps its words in General. General itself stays. */
  moveSectionToGeneral(sectionId: string): Dictionary {
    const section = this.sections.find((item) => item.id === sectionId)

    if (!section || sectionId === generalSectionId) return this

    return this.move(section.words, generalSectionId).removeSection(sectionId)
  }

  /** Puts a deleted section back with its words. It takes another name when its own was taken since. */
  restoreSection(section: DictionarySection, index: number): Dictionary {
    if (this.has(section.id)) return this

    const next = [...this.sections]
    const taken = new Set(this.sections.map((item) => lower(item.name)))
    let name = section.name

    for (let copy = 2; taken.has(lower(name)); copy++)
      name = `${section.name.slice(0, dictionaryLimits.sectionNameLength - ` ${copy}`.length).trimEnd()} ${copy}`

    next.splice(Math.min(index, next.length), 0, { ...section, name, words: [] })

    return new Dictionary(next).restore(
      section.words.map((word, at) => ({ sectionId: section.id, word, index: at })),
    )
  }

  /** Takes back `moveSectionToGeneral`. */
  undoSectionMove(section: DictionarySection, index: number): Dictionary {
    return this.restoreSection({ ...section, words: [] }, index).undoMove(
      section.words.map((word, at) => ({ sectionId: section.id, word, index: at })),
      generalSectionId,
    )
  }

  private has(sectionId: string): boolean {
    return this.sections.some((section) => section.id === sectionId)
  }

  private map(change: (section: DictionarySection) => DictionarySection): Dictionary {
    return new Dictionary(this.sections.map(change))
  }
}

import { dictionaryErrors } from './errors'
import { dictionaryLimits } from './limits'

/** Two spellings of the same word fold to the same text. */
export const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase()

export const normalizeWord = (text: string) => text.trim().replaceAll(/\s+/g, ' ')

/** Whether a text holds several words, as a pasted list does. */
export const isList = (text: string) => /[\n\r,;\t]/.test(text.trim())

export const parseWords = (text: string) =>
  text
    .split(/[\n\r,;\t]+/)
    .map(normalizeWord)
    .filter(Boolean)

/** Why a word cannot enter the dictionary, or an empty text when it can. */
export function wordProblem(word: string): string {
  if (!word.trim()) return dictionaryErrors.emptyWord
  if (word.length > dictionaryLimits.wordLength) return dictionaryErrors.longWord

  return ''
}

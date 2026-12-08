import { z } from 'zod'

export const dictionaryLimits = { words: 1000, wordLength: 100, sectionNameLength: 40 } as const

export const dictionaryMessages = {
  emptyWord: 'Enter a word',
  longWord: `Keep each entry to ${dictionaryLimits.wordLength} characters or fewer`,
} as const

export const generalSectionId = 'general'

export const dictionarySection = z
  .object({
    id: z.string(),
    name: z.string(),
    words: z.array(z.string()),
  })
  .strict()

export type DictionarySection = z.infer<typeof dictionarySection>

export function dictionaryWords(sections: readonly DictionarySection[]): string[] {
  return sections.flatMap((section) => section.words)
}

const generalSection = () => ({ id: generalSectionId, name: 'General', words: [] })

/** The dictionary as the settings file holds it. An old file holds a plain list of words. */
export const savedDictionary = z.preprocess(
  (value) => {
    if (value === undefined) return [generalSection()]
    if (Array.isArray(value) && value.every((word) => typeof word === 'string'))
      return [{ ...generalSection(), words: value }]

    return value
  },
  z
    .array(dictionarySection)
    .transform((sections) =>
      sections.some((section) => section.id === generalSectionId)
        ? sections
        : [generalSection(), ...sections],
    ),
)

/** The dictionary as the app window sends it. A word that repeats keeps its first spelling. */
export const editedDictionary = z
  .array(
    z
      .object({
        id: z.string().min(1),
        name: z
          .string()
          .trim()
          .min(1, 'Enter a section name')
          .max(
            dictionaryLimits.sectionNameLength,
            `Keep section names to ${dictionaryLimits.sectionNameLength} characters or fewer`,
          ),
        words: z.array(
          z
            .string()
            .trim()
            .min(1, dictionaryMessages.emptyWord)
            .max(dictionaryLimits.wordLength, dictionaryMessages.longWord),
        ),
      })
      .strict(),
  )
  .refine(
    (sections) => dictionaryWords(sections).length <= dictionaryLimits.words,
    `The dictionary holds up to ${dictionaryLimits.words} entries`,
  )
  .refine(
    (sections) => new Set(sections.map((section) => section.id)).size === sections.length,
    'Section ids must be unique',
  )
  .refine(
    (sections) =>
      new Set(sections.map((section) => section.name.toLocaleLowerCase())).size === sections.length,
    'A section with that name already exists',
  )
  .refine(
    (sections) => sections.some((section) => section.id === generalSectionId),
    'General is required',
  )
  .refine(
    (sections) =>
      sections.every((section) => section.id !== generalSectionId || section.name === 'General'),
    'General cannot be renamed',
  )
  .transform((sections) => {
    const seen = new Set<string>()

    return sections.map((section) => ({
      ...section,
      words: section.words.filter((word) => {
        const key = word.normalize('NFC').toLocaleLowerCase()

        if (seen.has(key)) return false

        seen.add(key)

        return true
      }),
    }))
  })

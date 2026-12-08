import { z } from 'zod'
import { Dictionary, generalSectionId, generalSectionName } from './dictionary'
import type { DictionarySection } from './dictionary'

const generalSection = (): DictionarySection => ({
  id: generalSectionId,
  name: generalSectionName,
  words: [],
})

/** The dictionary as the settings file holds it. An old file holds a plain list of words. */
export const savedDictionary = z.preprocess(
  (value) => {
    if (value === undefined) return [generalSection()]
    if (Array.isArray(value) && value.every((word) => typeof word === 'string'))
      return [{ ...generalSection(), words: value }]

    return value
  },
  z
    .array(z.object({ id: z.string(), name: z.string(), words: z.array(z.string()) }).strict())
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
        name: z.string().trim(),
        words: z.array(z.string().trim()),
      })
      .strict(),
  )
  .superRefine((sections, context) => {
    const problem = Dictionary.of(sections).problem()

    if (problem) context.addIssue({ code: 'custom', message: problem })
  })
  .transform((sections) => [...Dictionary.of(sections).withoutRepeats().sections])

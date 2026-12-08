import { z } from 'zod'
import { Dictionary, generalSectionId, generalSectionName } from './dictionary'
import type { CheckedSections, DictionarySection } from './dictionary'

// The one place that turns plain sections into a dictionary. Every other file starts from these schemas.
const accept = (sections: DictionarySection[]) => sections as CheckedSections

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
      accept(
        sections.some((section) => section.id === generalSectionId)
          ? sections
          : [generalSection(), ...sections],
      ),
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
    const problem = Dictionary.of(accept(sections)).problem()

    if (problem) context.addIssue({ code: 'custom', message: problem })
  })
  .transform((sections) => accept([...Dictionary.of(accept(sections)).withoutRepeats().sections]))

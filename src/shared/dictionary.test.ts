import { expect, test } from 'vitest'
import { dictionaryWords } from './dictionary'
import { requests } from './app-ipc'

const general = { id: 'general', name: 'General', words: ['OpenYap'] }
const work = { id: 'work', name: 'Work', words: ['CMG'] }
const parse = (dictionary: unknown) => requests.saveDictionary.input.safeParse({ dictionary })

test('dictionaryWords flattens in section and word order without section names', () => {
  expect(dictionaryWords([general, work])).toEqual(['OpenYap', 'CMG'])
  expect(dictionaryWords([])).toEqual([])
})

test('saveDictionary trims and deduplicates words across sections, keeping the first spelling', () => {
  expect(
    requests.saveDictionary.input.parse({
      dictionary: [
        { ...general, words: [' OpenYap ', 'Güines'] },
        { ...work, name: ' Work ', words: ['openyap', 'Gu\u0308ines', ' CMG '] },
      ],
    }).dictionary,
  ).toEqual([{ ...general, words: ['OpenYap', 'Güines'] }, work])
})

test('saveDictionary applies its word limit globally before deduplication', () => {
  const words = Array.from({ length: 500 }, (_, i) => `Word ${i}`)

  expect(
    parse([
      { ...general, words },
      { ...work, words },
    ]).success,
  ).toBe(true)

  expect(
    parse([
      { ...general, words },
      { ...work, words: [...words, 'one more'] },
    ]).success,
  ).toBe(false)

  for (const words of [[''], [' '.repeat(2)], ['x'.repeat(101)]])
    expect(parse([{ ...general, words }]).success).toBe(false)
})

test('saveDictionary requires General, unique ids and trimmed case-insensitive section names', () => {
  for (const dictionary of [
    [],
    [work],
    [{ ...general, name: 'Renamed' }],
    [general, { ...work, id: 'general' }],
    [general, { ...work, name: ' general ' }],
    [general, { ...work, name: '' }],
    [general, { ...work, name: 'x'.repeat(41) }],
  ])
    expect(parse(dictionary).success).toBe(false)
  expect(parse([general, { ...work, name: 'x'.repeat(40) }]).success).toBe(true)
})

import { expect, test } from 'vitest'
import { requests } from '@shared/app-ipc'
import { Dictionary } from './dictionary'
import { savedDictionary } from './schema'

const general = { id: 'general', name: 'General', words: ['OpenYap'] }
const work = { id: 'work', name: 'Work', words: ['CMG'] }
const parse = (dictionary: unknown) => requests.saveDictionary.input.safeParse({ dictionary })

test('the words of a dictionary come in section and word order, without section names', () => {
  expect(Dictionary.of(savedDictionary.parse([general, work])).words).toEqual(['OpenYap', 'CMG'])
  expect(Dictionary.of(savedDictionary.parse([])).words).toEqual([])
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

test('saveDictionary names the first rule that a dictionary breaks', () => {
  const message = (dictionary: unknown) => parse(dictionary).error?.issues[0]?.message

  expect(message([{ ...general, words: [' '] }])).toBe('Enter a word')

  expect(message([{ ...general, words: ['x'.repeat(101)] }])).toBe(
    'Keep each entry to 100 characters or fewer',
  )

  expect(message([general, { ...work, name: ' ' }])).toBe('Enter a section name')

  expect(message([general, { ...work, name: 'x'.repeat(41) }])).toBe(
    'Keep section names to 40 characters or fewer',
  )

  expect(message([general, { ...work, name: 'x'.repeat(41), words: [''] }])).toBe(
    'Keep section names to 40 characters or fewer',
  )

  expect(
    message([{ ...general, words: Array.from({ length: 1001 }, (_, i) => `Word ${i}`) }]),
  ).toBe('The dictionary holds up to 1000 entries')

  expect(message([general, { ...work, id: 'general' }])).toBe('Section ids must be unique')

  expect(message([general, { ...work, id: 'general', name: 'general' }])).toBe(
    'Section ids must be unique',
  )

  expect(message([general, { ...work, name: ' general ' }])).toBe(
    'A section with that name already exists',
  )

  expect(message([work])).toBe('General is required')
  expect(message([work, { ...work, id: 'more' }])).toBe('A section with that name already exists')
  expect(message([{ ...general, name: 'Renamed' }])).toBe('General cannot be renamed')
})

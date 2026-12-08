import { describe, expect, it } from 'vitest'
import { Dictionary } from './dictionary'
import type { DictionarySection } from './dictionary'
import { savedDictionary } from './schema'
import { parseWords } from './words'

// A dictionary as the settings file would hold these sections.
const dictionaryOf = (sections: readonly DictionarySection[]) =>
  Dictionary.of(savedDictionary.parse(sections))

const general = (words: string[]): DictionarySection[] => [
  { id: 'general', name: 'General', words },
]

const grouped = () => [...general(['OpenYap']), { id: 'work', name: 'Work', words: ['Zod'] }]

describe('dictionary words', () => {
  it('parses lists while preserving spaces inside names', () => {
    expect(parseWords(' Claude  Code,OpenYap;\n Güines\tZod\r')).toEqual([
      'Claude Code',
      'OpenYap',
      'Güines',
      'Zod',
    ])
  })

  it('adds into the chosen section and detects duplicates across sections', () => {
    const result = dictionaryOf(grouped()).add(` openyap, Vercel; zod; ${'a'.repeat(101)}`, 'work')

    expect(result.dictionary.sections).toEqual([
      ...general(['OpenYap']),
      { id: 'work', name: 'Work', words: ['Zod', 'Vercel'] },
    ])

    expect(result.message).toBe('Added 1 word, 2 already there, 1 too long')
    expect(dictionaryOf(general([])).add('a'.repeat(100)).added).toHaveLength(1)
    expect(dictionaryOf(general([])).add(' \n ').message).toBe('Enter a word')
    expect(dictionaryOf(general(['Güines'])).add('Gu\u0308ines').added).toHaveLength(0)
  })

  it('stops at 1000 across sections without dropping saved entries', () => {
    const sections = [
      ...general(Array.from({ length: 998 }, (_, i) => `Word ${i}`)),
      { id: 'work', name: 'Work', words: ['Zod'] },
    ]

    const result = dictionaryOf(sections).add('One, Two', 'work')

    expect(result.dictionary.words).toHaveLength(1000)
    expect(result.dictionary.sections.at(-1)?.words).toEqual(['Zod', 'One'])
    expect(result.message).toBe('Added 1 word, 1 over the limit of 1000')
  })

  it('validates edits across sections and keeps the word in its section', () => {
    expect(dictionaryOf(grouped()).rename('Zod', ' openyap ').ok).toBe(false)
    expect(dictionaryOf(grouped()).rename('Zod', '').ok).toBe(false)

    const renamed = dictionaryOf(grouped()).rename('Zod', ' Claude  Code ')

    expect(renamed).toMatchObject({ ok: true, word: 'Claude Code' })

    expect(renamed.ok && renamed.dictionary.sections).toEqual([
      ...general(['OpenYap']),
      { id: 'work', name: 'Work', words: ['Claude Code'] },
    ])
  })

  it('tells where words sit, so a deletion can put them back', () => {
    const dictionary = dictionaryOf([
      ...general(['OpenYap', 'Claude Code']),
      { id: 'work', name: 'Work', words: ['Zod'] },
    ])

    const positions = dictionary.positions(['Zod', 'Claude Code', 'Missing'])

    expect(positions).toEqual([
      { sectionId: 'general', word: 'Claude Code', index: 1 },
      { sectionId: 'work', word: 'Zod', index: 0 },
    ])

    expect(dictionary.remove(['Zod', 'Claude Code']).restore(positions).sections).toEqual(
      dictionary.sections,
    )
  })

  it('removes across sections and restores words to their section and index', () => {
    const sections = grouped()
    const removed = dictionaryOf(sections).remove(['OpenYap', 'Zod']).sections

    expect(dictionaryOf(removed).words).toEqual([])

    expect(
      dictionaryOf(removed).restore([
        { sectionId: 'general', word: 'OpenYap', index: 0 },
        { sectionId: 'work', word: 'Zod', index: 0 },
      ]).sections,
    ).toEqual(sections)

    expect(
      dictionaryOf(general(['Zod'])).restore([{ sectionId: 'work', word: 'Zod', index: 0 }])
        .sections,
    ).toEqual(general(['Zod']))
  })

  it('moves one word to the end of its destination without changing the input', () => {
    const sections = grouped()

    expect(dictionaryOf(sections).move(['OpenYap'], 'work').sections).toEqual([
      ...general([]),
      { id: 'work', name: 'Work', words: ['Zod', 'OpenYap'] },
    ])

    expect(sections).toEqual(grouped())
  })

  it('reorders sections, including General, without changing their words or other sections', () => {
    const sections = [...grouped(), { id: 'notes', name: 'Notes', words: ['First', 'Second'] }]

    const start = dictionaryOf(sections)
    const moved = start.moveSection('work', 0).sections

    expect(moved.map((section) => section.id)).toEqual(['work', 'general', 'notes'])
    expect(moved[0]).toBe(start.sections[1])
    expect(moved[1]).toBe(start.sections[0])
    expect(moved[2]).toBe(start.sections[2])

    expect(dictionaryOf(sections).moveSection('general', 2).sections).toEqual([
      sections[1],
      sections[2],
      sections[0],
    ])

    expect(sections.map((section) => section.id)).toEqual(['general', 'work', 'notes'])
  })

  it('clamps section moves and leaves unknown ids or unchanged indexes alone', () => {
    const sections = grouped()

    expect(dictionaryOf(sections).moveSection('work', -10).sections).toEqual([
      sections[1],
      sections[0],
    ])

    expect(dictionaryOf(sections).moveSection('general', 10).sections).toEqual([
      sections[1],
      sections[0],
    ])

    expect(dictionaryOf(sections).moveSection('work', 1).sections).toEqual(sections)
    expect(dictionaryOf(sections).moveSection('work', 10).sections).toEqual(sections)
    expect(dictionaryOf(sections).moveSection('missing', 0).sections).toEqual(sections)
    expect(dictionaryOf([]).moveSection('missing', 0).sections).toEqual(general([]))
  })

  it('moves words from two sections in their current order and leaves destination words in place', () => {
    const sections = [
      ...general(['First', 'Stay', 'Second']),
      { id: 'work', name: 'Work', words: ['Third', 'Fourth'] },
      { id: 'notes', name: 'Notes', words: ['Already', 'Last'] },
    ]

    expect(
      dictionaryOf(sections).move(['Fourth', 'Already', 'Second', 'First'], 'notes').sections,
    ).toEqual([
      ...general(['Stay']),
      { id: 'work', name: 'Work', words: ['Third'] },
      { id: 'notes', name: 'Notes', words: ['Already', 'Last', 'First', 'Second', 'Fourth'] },
    ])
  })

  it('does nothing for its own section, unknown words, or an unknown destination', () => {
    const sections = grouped()

    expect(dictionaryOf(sections).move(['OpenYap'], 'general').sections).toEqual(sections)
    expect(dictionaryOf(sections).move(['Missing'], 'work').sections).toEqual(sections)
    expect(dictionaryOf(sections).move(['OpenYap'], 'missing').sections).toEqual(sections)
  })

  it('undoes a move to restore the original sections and indexes', () => {
    const sections = [
      ...general(['First', 'Stay', 'Second']),
      { id: 'work', name: 'Work', words: ['Third', 'Fourth'] },
      { id: 'notes', name: 'Notes', words: ['Already'] },
    ]

    const words = ['First', 'Second', 'Fourth']

    const positions = [
      { sectionId: 'general', word: 'First', index: 0 },
      { sectionId: 'general', word: 'Second', index: 2 },
      { sectionId: 'work', word: 'Fourth', index: 1 },
    ]

    expect(
      dictionaryOf(dictionaryOf(sections).move(words, 'notes').sections).undoMove(
        positions,
        'notes',
      ).sections,
    ).toEqual(sections)
  })

  it('keeps a moved word when its source section is gone before undo', () => {
    const positions = [{ sectionId: 'work', word: 'Katana', index: 0 }]

    const moved = dictionaryOf([
      ...general([]),
      { id: 'work', name: 'Work', words: ['Katana'] },
    ]).move(['Katana'], 'general').sections

    const sourceDeleted = moved.filter((section) => section.id !== 'work')

    expect(dictionaryOf(sourceDeleted).undoMove(positions, 'general').sections).toEqual(
      general(['Katana']),
    )
  })

  it('leaves a moved word alone when it left the destination before undo', () => {
    const positions = [{ sectionId: 'general', word: 'Zod', index: 0 }]

    const later = [
      ...general([]),
      { id: 'work', name: 'Work', words: [] },
      { id: 'notes', name: 'Notes', words: ['Zod'] },
    ]

    expect(dictionaryOf(later).undoMove(positions, 'work').sections).toEqual(later)
  })

  it('restores a deleted section without taking back words added since', () => {
    const work = { id: 'work', name: 'Work', words: ['OpenYap', 'Zod'] }
    const later = [...general([]), { id: 'notes', name: 'Notes', words: ['openyap'] }]

    expect(dictionaryOf(later).restoreSection(work, 1).sections).toEqual([
      ...general([]),
      { ...work, words: ['Zod'] },
      { id: 'notes', name: 'Notes', words: ['openyap'] },
    ])

    expect(dictionaryOf([...general([]), work]).restoreSection(work, 0).sections).toEqual([
      ...general([]),
      work,
    ])
  })

  it('deletes a section while appending its words to General in saved order', () => {
    const work = { id: 'work', name: 'Work', words: ['Zod', 'Cursor', 'Vercel'] }
    const notes = { id: 'notes', name: 'Notes', words: ['Notebook'] }

    const sections = [...general(['OpenYap', 'Claude Code']), work, notes]

    expect(dictionaryOf(sections).moveSectionToGeneral('work').sections).toEqual([
      ...general(['OpenYap', 'Claude Code', 'Zod', 'Cursor', 'Vercel']),
      notes,
    ])

    expect(sections).toEqual([...general(['OpenYap', 'Claude Code']), work, notes])
  })

  it('undoes a section move with its original section index and word order', () => {
    const work = { id: 'work', name: 'Work', words: ['Zod', 'Cursor', 'Vercel'] }

    const sections = [
      ...general(['OpenYap']),
      work,
      { id: 'notes', name: 'Notes', words: ['Notebook'] },
    ]

    expect(
      dictionaryOf(dictionaryOf(sections).moveSectionToGeneral('work').sections).undoSectionMove(
        work,
        1,
      ).sections,
    ).toEqual(sections)
  })

  it('undoes a section move without reclaiming words moved elsewhere or deleted since', () => {
    const work = { id: 'work', name: 'Work', words: ['Zod', 'Cursor', 'Vercel', 'Katana'] }

    const sections = [
      ...general(['OpenYap']),
      work,
      { id: 'notes', name: 'Notes', words: ['Notebook'] },
    ]

    const moved = dictionaryOf(sections).moveSectionToGeneral('work').sections

    const later = dictionaryOf(dictionaryOf(moved).move(['Cursor'], 'notes').sections).remove([
      'Vercel',
    ]).sections

    expect(dictionaryOf(later).undoSectionMove(work, 1).sections).toEqual([
      ...general(['OpenYap']),
      { ...work, words: ['Zod', 'Katana'] },
      { id: 'notes', name: 'Notes', words: ['Notebook', 'Cursor'] },
    ])
  })

  it('leaves unknown sections and permanent General alone when deleting with a move', () => {
    const sections = grouped()

    expect(dictionaryOf(sections).moveSectionToGeneral('missing').sections).toEqual(sections)
    expect(dictionaryOf(sections).moveSectionToGeneral('general').sections).toEqual(sections)
  })

  it('renames a restored section whose name was taken since it was deleted', () => {
    const work = { id: 'work', name: 'Work', words: ['Zod'] }

    const later = [
      ...general([]),
      { id: 'new-work', name: 'work', words: [] },
      { id: 'other', name: 'Work 2', words: [] },
    ]

    expect(dictionaryOf(later).restoreSection(work, 1).sections).toEqual([
      ...general([]),
      { ...work, name: 'Work 3' },
      ...later.slice(1),
    ])

    const long = { id: 'long', name: 'L'.repeat(40), words: [] }

    expect(
      dictionaryOf([...general([]), { ...long, id: 'taken' }]).restoreSection(long, 1).sections[1]
        ?.name,
    ).toBe(`${'L'.repeat(38)} 2`)
  })
})

it('keeps an add in General when its queued section creation was rejected', () => {
  expect(dictionaryOf(general([])).add('OpenYap', 'rejected-section').dictionary.sections).toEqual(
    general(['OpenYap']),
  )
})

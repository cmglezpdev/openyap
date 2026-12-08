import { describe, expect, it } from 'vitest'
import { dictionaryWords } from '@shared/dictionary'
import type { DictionarySection } from '@shared/dictionary'
import {
  addWords,
  moveSection,
  moveSectionToGeneral,
  moveWords,
  parseWords,
  renameWord,
  removeWords,
  restoreSection,
  restoreWords,
  sortSections,
  sortWords,
  undoMove,
  undoSectionMove,
} from './words'
import { dictionaryQueue } from './save-queue'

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
    const result = addWords(grouped(), ` openyap, Vercel; zod; ${'a'.repeat(101)}`, 'work')

    expect(result.words).toEqual([
      ...general(['OpenYap']),
      { id: 'work', name: 'Work', words: ['Zod', 'Vercel'] },
    ])

    expect(result.message).toBe('Added 1 word, 2 already there, 1 too long')
    expect(addWords(general([]), 'a'.repeat(100)).added).toHaveLength(1)
    expect(addWords(general([]), ' \n ').message).toBe('Enter a word')
    expect(addWords(general(['Güines']), 'Gu\u0308ines').added).toHaveLength(0)
  })

  it('stops at 1000 across sections without dropping saved entries', () => {
    const sections = [
      ...general(Array.from({ length: 998 }, (_, i) => `Word ${i}`)),
      { id: 'work', name: 'Work', words: ['Zod'] },
    ]

    const result = addWords(sections, 'One, Two', 'work')

    expect(dictionaryWords(result.words)).toHaveLength(1000)
    expect(result.words.at(-1)?.words).toEqual(['Zod', 'One'])
    expect(result.message).toBe('Added 1 word, 1 over the limit of 1000')
  })

  it('sorts naturally and brings accent-insensitive matches forward', () => {
    const words = ['Zod', 'Word 10', 'Güines', 'Word 2']

    expect(sortWords(words, 'az')).toEqual(['Güines', 'Word 2', 'Word 10', 'Zod'])
    expect(sortWords(words, 'new', 'gui')).toEqual(['Güines', 'Word 2', 'Word 10', 'Zod'])
    expect(words[0]).toBe('Zod')
  })

  it('finds matching sections and puts their matches first without changing section order', () => {
    const sections = [
      ...general(['Claude Code', 'OpenYap', 'Güines']),
      { id: 'work', name: 'Work', words: ['Cursor', 'Claude Desktop'] },
      { id: 'places', name: 'Places', words: ['Mexico'] },
      { id: 'empty', name: 'Empty', words: [] },
    ]

    expect(sortSections(sections, 'new', 'claude')).toEqual([
      ...general(['Claude Code', 'Güines', 'OpenYap']),
      { id: 'work', name: 'Work', words: ['Claude Desktop', 'Cursor'] },
    ])

    expect(sortSections(sections, 'az', 'gui')).toEqual([
      ...general(['Güines', 'Claude Code', 'OpenYap']),
    ])

    expect(sortSections(sections, 'new', 'missing')).toEqual([])

    expect(sortSections(sections, 'az').map((section) => section.id)).toEqual([
      'general',
      'work',
      'places',
      'empty',
    ])

    expect(sections[0]?.words).toEqual(['Claude Code', 'OpenYap', 'Güines'])
  })

  it('validates edits across sections and keeps the word in its section', () => {
    expect(renameWord(grouped(), 'Zod', ' openyap ').ok).toBe(false)
    expect(renameWord(grouped(), 'Zod', '').ok).toBe(false)

    expect(renameWord(grouped(), 'Zod', ' Claude  Code ')).toEqual({
      ok: true,
      words: [...general(['OpenYap']), { id: 'work', name: 'Work', words: ['Claude Code'] }],
      word: 'Claude Code',
    })
  })

  it('removes across sections and restores words to their section and index', () => {
    const sections = grouped()
    const removed = removeWords(sections, ['OpenYap', 'Zod'])

    expect(dictionaryWords(removed)).toEqual([])

    expect(
      restoreWords(removed, [
        { sectionId: 'general', word: 'OpenYap', index: 0 },
        { sectionId: 'work', word: 'Zod', index: 0 },
      ]),
    ).toEqual(sections)

    expect(restoreWords(general(['Zod']), [{ sectionId: 'work', word: 'Zod', index: 0 }])).toEqual(
      general(['Zod']),
    )
  })

  it('moves one word to the end of its destination without changing the input', () => {
    const sections = grouped()

    expect(moveWords(sections, ['OpenYap'], 'work')).toEqual([
      ...general([]),
      { id: 'work', name: 'Work', words: ['Zod', 'OpenYap'] },
    ])

    expect(sections).toEqual(grouped())
  })

  it('reorders sections, including General, without changing their words or other sections', () => {
    const sections = [...grouped(), { id: 'notes', name: 'Notes', words: ['First', 'Second'] }]

    const moved = moveSection(sections, 'work', 0)

    expect(moved.map((section) => section.id)).toEqual(['work', 'general', 'notes'])
    expect(moved[0]).toBe(sections[1])
    expect(moved[1]).toBe(sections[0])
    expect(moved[2]).toBe(sections[2])
    expect(moveSection(sections, 'general', 2)).toEqual([sections[1], sections[2], sections[0]])
    expect(sections.map((section) => section.id)).toEqual(['general', 'work', 'notes'])
  })

  it('clamps section moves and leaves unknown ids or unchanged indexes alone', () => {
    const sections = grouped()

    expect(moveSection(sections, 'work', -10)).toEqual([sections[1], sections[0]])
    expect(moveSection(sections, 'general', 10)).toEqual([sections[1], sections[0]])
    expect(moveSection(sections, 'work', 1)).toEqual(sections)
    expect(moveSection(sections, 'work', 10)).toEqual(sections)
    expect(moveSection(sections, 'missing', 0)).toEqual(sections)
    expect(moveSection([], 'missing', 0)).toEqual([])
  })

  it('moves words from two sections in their current order and leaves destination words in place', () => {
    const sections = [
      ...general(['First', 'Stay', 'Second']),
      { id: 'work', name: 'Work', words: ['Third', 'Fourth'] },
      { id: 'notes', name: 'Notes', words: ['Already', 'Last'] },
    ]

    expect(moveWords(sections, ['Fourth', 'Already', 'Second', 'First'], 'notes')).toEqual([
      ...general(['Stay']),
      { id: 'work', name: 'Work', words: ['Third'] },
      { id: 'notes', name: 'Notes', words: ['Already', 'Last', 'First', 'Second', 'Fourth'] },
    ])
  })

  it('does nothing for its own section, unknown words, or an unknown destination', () => {
    const sections = grouped()

    expect(moveWords(sections, ['OpenYap'], 'general')).toEqual(sections)
    expect(moveWords(sections, ['Missing'], 'work')).toEqual(sections)
    expect(moveWords(sections, ['OpenYap'], 'missing')).toEqual(sections)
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

    expect(undoMove(moveWords(sections, words, 'notes'), positions, 'notes')).toEqual(sections)
  })

  it('keeps a moved word when its source section is gone before undo', () => {
    const positions = [{ sectionId: 'work', word: 'Katana', index: 0 }]

    const moved = moveWords(
      [...general([]), { id: 'work', name: 'Work', words: ['Katana'] }],
      ['Katana'],
      'general',
    )

    const sourceDeleted = moved.filter((section) => section.id !== 'work')

    expect(undoMove(sourceDeleted, positions, 'general')).toEqual(general(['Katana']))
  })

  it('leaves a moved word alone when it left the destination before undo', () => {
    const positions = [{ sectionId: 'general', word: 'Zod', index: 0 }]

    const later = [
      ...general([]),
      { id: 'work', name: 'Work', words: [] },
      { id: 'notes', name: 'Notes', words: ['Zod'] },
    ]

    expect(undoMove(later, positions, 'work')).toEqual(later)
  })

  it('restores a deleted section without taking back words added since', () => {
    const work = { id: 'work', name: 'Work', words: ['OpenYap', 'Zod'] }
    const later = [...general([]), { id: 'notes', name: 'Notes', words: ['openyap'] }]

    expect(restoreSection(later, work, 1)).toEqual([
      ...general([]),
      { ...work, words: ['Zod'] },
      { id: 'notes', name: 'Notes', words: ['openyap'] },
    ])

    expect(restoreSection([...general([]), work], work, 0)).toEqual([...general([]), work])
  })

  it('deletes a section while appending its words to General in saved order', () => {
    const work = { id: 'work', name: 'Work', words: ['Zod', 'Cursor', 'Vercel'] }
    const notes = { id: 'notes', name: 'Notes', words: ['Notebook'] }

    const sections = [...general(['OpenYap', 'Claude Code']), work, notes]

    expect(moveSectionToGeneral(sections, 'work')).toEqual([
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

    expect(undoSectionMove(moveSectionToGeneral(sections, 'work'), work, 1)).toEqual(sections)
  })

  it('undoes a section move without reclaiming words moved elsewhere or deleted since', () => {
    const work = { id: 'work', name: 'Work', words: ['Zod', 'Cursor', 'Vercel', 'Katana'] }

    const sections = [
      ...general(['OpenYap']),
      work,
      { id: 'notes', name: 'Notes', words: ['Notebook'] },
    ]

    const moved = moveSectionToGeneral(sections, 'work')
    const later = removeWords(moveWords(moved, ['Cursor'], 'notes'), ['Vercel'])

    expect(undoSectionMove(later, work, 1)).toEqual([
      ...general(['OpenYap']),
      { ...work, words: ['Zod', 'Katana'] },
      { id: 'notes', name: 'Notes', words: ['Notebook', 'Cursor'] },
    ])
  })

  it('leaves unknown sections and permanent General alone when deleting with a move', () => {
    const sections = grouped()

    expect(moveSectionToGeneral(sections, 'missing')).toEqual(sections)
    expect(moveSectionToGeneral(sections, 'general')).toEqual(sections)
  })

  it('renames a restored section whose name was taken since it was deleted', () => {
    const work = { id: 'work', name: 'Work', words: ['Zod'] }

    const later = [
      ...general([]),
      { id: 'new-work', name: 'work', words: [] },
      { id: 'other', name: 'Work 2', words: [] },
    ]

    expect(restoreSection(later, work, 1)).toEqual([
      ...general([]),
      { ...work, name: 'Work 3' },
      ...later.slice(1),
    ])

    const long = { id: 'long', name: 'L'.repeat(40), words: [] }

    expect(restoreSection([...general([]), { ...long, id: 'taken' }], long, 1)[1]?.name).toBe(
      `${'L'.repeat(38)} 2`,
    )
  })
})

it('rolls back only failed changes before replaying later section and word edits', async () => {
  const requests: DictionarySection[][] = []

  const replies: ((
    reply: { ok: true; words: DictionarySection[] } | { ok: false; error: string },
  ) => void)[] = []

  const errors: string[] = []

  const queue = dictionaryQueue({
    initial: general(['Original']),
    save: (words) => {
      requests.push(words)

      return new Promise((resolve) => replies.push(resolve))
    },
    onError: (error) => errors.push(error),
  })

  queue.change((sections) => [...sections, { id: 'work', name: 'Work', words: [] }])
  queue.change((sections) => addWords(sections, 'Second').words)
  queue.change((sections) => removeWords(sections, ['Original']))
  expect(dictionaryWords(queue.getSnapshot())).toEqual(['Second'])
  expect(requests[0]).toEqual([...general(['Original']), { id: 'work', name: 'Work', words: [] }])
  replies[0]?.({ ok: false, error: 'Disk failed' })
  await Promise.resolve()
  expect(errors).toEqual(['Disk failed'])
  expect(requests[1]).toEqual(general(['Original', 'Second']))
  expect(queue.getSnapshot()).toEqual(general(['Second']))
  replies[1]?.({ ok: true, words: general(['Original', 'Second']) })
  await Promise.resolve()
  expect(requests[2]).toEqual(general(['Second']))
  replies[2]?.({ ok: true, words: general(['Second']) })
  await Promise.resolve()
  expect(queue.getSnapshot()).toEqual(general(['Second']))
})

it('keeps an add in General when its queued section creation was rejected', () => {
  expect(addWords(general([]), 'OpenYap', 'rejected-section').words).toEqual(general(['OpenYap']))
})

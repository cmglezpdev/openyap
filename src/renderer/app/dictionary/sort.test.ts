import type { DictionarySection } from '@shared/dictionary/dictionary'
import { describe, expect, it } from 'vitest'
import { sortSections, sortWords } from './sort'

const general = (words: string[]): DictionarySection[] => [
  { id: 'general', name: 'General', words },
]

describe('dictionary order', () => {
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
})

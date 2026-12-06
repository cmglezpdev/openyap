import { describe, expect, it } from 'vitest'
import { addWords, parseWords, renameWord, sortWords } from './words'
import { dictionaryQueue } from './save-queue'

describe('dictionary words', () => {
  it('parses lists while preserving spaces inside names', () => {
    expect(parseWords(' Claude  Code,OpenYap;\n Güines\tZod\r')).toEqual([
      'Claude Code',
      'OpenYap',
      'Güines',
      'Zod',
    ])
  })

  it('adds valid entries, folds duplicates, and reports every skipped entry', () => {
    const result = addWords(['OpenYap'], ` openyap, Zod; zod; ${'a'.repeat(101)}`)

    expect(result.words).toEqual(['OpenYap', 'Zod'])
    expect(result.message).toBe('Added 1 word, 2 already there, 1 too long')
    expect(addWords([], 'a'.repeat(100)).added).toHaveLength(1)
    expect(addWords([], ' \n ').message).toBe('Enter a word')
    expect(addWords(['Güines'], 'Gu\u0308ines').added).toHaveLength(0)
  })

  it('stops at 1000 without dropping the entries already saved', () => {
    const words = Array.from({ length: 999 }, (_, i) => `Word ${i}`)
    const result = addWords(words, 'One, Two')

    expect(result.words).toHaveLength(1000)
    expect(result.words.at(-1)).toBe('One')
    expect(result.message).toBe('Added 1 word, 1 over the limit of 1000')
  })

  it('sorts naturally and brings accent-insensitive matches forward', () => {
    const words = ['Zod', 'Word 10', 'Güines', 'Word 2']

    expect(sortWords(words, 'az')).toEqual(['Güines', 'Word 2', 'Word 10', 'Zod'])
    expect(sortWords(words, 'new', 'gui')).toEqual(['Güines', 'Word 2', 'Word 10', 'Zod'])
    expect(words[0]).toBe('Zod')
  })

  it('validates inline edits and preserves the insertion order', () => {
    expect(renameWord(['Zod', 'OpenYap'], 'Zod', ' openyap ').ok).toBe(false)
    expect(renameWord(['Zod'], 'Zod', '').ok).toBe(false)

    expect(renameWord(['Zod', 'OpenYap'], 'Zod', ' Claude  Code ')).toEqual({
      ok: true,
      words: ['Claude Code', 'OpenYap'],
      word: 'Claude Code',
    })
  })
})

it('serializes replacements and rolls back only failed changes before replaying later edits', async () => {
  const requests: string[][] = []

  const replies: ((reply: { ok: true; words: string[] } | { ok: false; error: string }) => void)[] =
    []

  const errors: string[] = []

  const queue = dictionaryQueue({
    initial: ['Original'],
    save: (words) => {
      requests.push(words)

      return new Promise((resolve) => replies.push(resolve))
    },
    onError: (error) => errors.push(error),
  })

  queue.change((words) => addWords(words, 'First').words)
  queue.change((words) => addWords(words, 'Second').words)
  queue.change((words) => words.filter((word) => word !== 'Original'))
  expect(queue.getSnapshot()).toEqual(['First', 'Second'])
  expect(requests).toEqual([['Original', 'First']])
  replies[0]?.({ ok: false, error: 'Disk failed' })
  await Promise.resolve()
  expect(errors).toEqual(['Disk failed'])
  expect(requests[1]).toEqual(['Original', 'Second'])
  expect(queue.getSnapshot()).toEqual(['Second'])
  replies[1]?.({ ok: true, words: ['Original', 'Second'] })
  await Promise.resolve()
  expect(requests[2]).toEqual(['Second'])
  replies[2]?.({ ok: true, words: ['Second'] })
  await Promise.resolve()
  expect(queue.getSnapshot()).toEqual(['Second'])
})

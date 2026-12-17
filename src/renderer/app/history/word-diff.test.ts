import { describe, expect, it } from 'vitest'
import { wordDiff } from './word-diff'

function reconstruct(raw: string, clean: string) {
  const diff = wordDiff(raw, clean)

  expect(diff.kind).toBe('diff')
  if (diff.kind !== 'diff') throw new Error('Expected a diff')

  expect(
    diff.parts
      .filter((part) => part.kind !== 'added')
      .map((part) => part.text)
      .join(''),
  ).toBe(raw)

  expect(
    diff.parts
      .filter((part) => part.kind !== 'removed')
      .map((part) => part.text)
      .join('')
      .trim()
      .replace(/\s+/gu, ' '),
  ).toBe(clean.trim().replace(/\s+/gu, ' '))

  return diff.parts
}

describe('word diff', () => {
  it('marks removed filler and added cleanup words', () => {
    const parts = reconstruct('um we should ship it', 'we should ship this today')

    expect(
      parts
        .filter((part) => part.kind === 'removed')
        .map((part) => part.text.trim())
        .filter(Boolean),
    ).toEqual(['um', 'it'])

    expect(
      parts
        .filter((part) => part.kind === 'added')
        .map((part) => part.text.trim())
        .filter(Boolean),
    ).toEqual(['this', 'today'])
  })

  it('keeps identical words and preserves raw whitespace', () => {
    expect(
      reconstruct('hello  world\n', 'hello world')
        .filter((part) => part.text.trim())
        .every((part) => part.kind === 'same'),
    ).toBe(true)
  })

  it('handles empty inputs, punctuation, repeats and non-Latin words', () => {
    for (const [raw, clean] of [
      ['', ''],
      ['', 'hello'],
      ['hello', ''],
      ['go go now', 'go now now'],
      ['你好 世界 um', '你好 世界'],
      ['hello world', 'Hello world.'],
    ] satisfies [string, string][]) {
      reconstruct(raw, clean)
    }
  })

  it('chooses the longest common word subsequence', () => {
    const parts = reconstruct('a b c d', 'b c a d')

    expect(
      parts
        .filter((part) => part.kind === 'same')
        .map((part) => part.text.trim())
        .filter(Boolean),
    ).toEqual(['b', 'c', 'd'])
  })

  it('falls back to plain raw before allocating a huge matrix', () => {
    const raw = 'long '.repeat(2500)

    expect(wordDiff(raw, 'other '.repeat(2500))).toEqual({ kind: 'plain', text: raw })
    expect(wordDiff('x'.repeat(100_001), '')).toEqual({ kind: 'plain', text: 'x'.repeat(100_001) })
  })

  it('diffs a 1000-word dictation quickly', () => {
    const words = Array.from({ length: 1000 }, (_, index) => `word${index % 97}`)
    const raw = words.map((word, index) => (index % 9 === 0 ? `um ${word}` : word)).join(' ')
    const clean = words.map((word, index) => (index % 11 === 0 ? `${word},` : word)).join(' ')
    const started = performance.now()

    expect(wordDiff(raw, clean).kind).toBe('diff')
    expect(performance.now() - started).toBeLessThan(50)
  })
})

import { expect, test } from 'vitest'
import { diffWords } from './diff'

test('words that change only case, accents or punctuation are touched, and the rest is cut or added', () => {
  expect(
    diffWords('eh ayer termine la pagina con tan stack', 'Ayer terminé la página con TanStack.'),
  ).toEqual([
    { kind: 'cut', text: 'eh' },
    { kind: 'touch', text: 'Ayer' },
    { kind: 'touch', text: 'terminé' },
    { kind: 'same', text: 'la' },
    { kind: 'touch', text: 'página' },
    { kind: 'same', text: 'con' },
    { kind: 'cut', text: 'tan stack' },
    { kind: 'add', text: 'TanStack.' },
  ])
})

test('line breaks of the result stay and those of the text are dropped', () => {
  expect(diffWords('one\ntwo', 'one two\nthree')).toEqual([
    { kind: 'same', text: 'one two' },
    { kind: 'break' },
    { kind: 'add', text: 'three' },
  ])
})

test('texts that are too long to compare show the result alone', () => {
  const long = 'word '.repeat(2100).trim()

  expect(diffWords(long, `${long} end`)).toEqual([{ kind: 'same', text: `${long} end` }])
})

import { expect, test } from 'vitest'
import {
  columnIds,
  defaultPreferences,
  moveColumn,
  nextSort,
  readPreferences,
} from '@/analytics/table-preferences'

test('keeps saved preferences and drops the ones that do not fit', () => {
  const saved = { ...defaultPreferences(), hidden: ['cost'], size: '50' }

  expect(readPreferences(JSON.stringify(saved))).toEqual(saved)
  expect(readPreferences(null)).toEqual(defaultPreferences())
  expect(readPreferences('{')).toEqual(defaultPreferences())

  for (const broken of [
    { ...saved, order: ['time'] },
    { ...saved, order: columnIds.map(() => 'time') },
    { ...saved, hidden: ['time'] },
    { ...saved, size: '7' },
  ])
    expect(readPreferences(JSON.stringify(broken))).toEqual(defaultPreferences())
})

test('sorts numbers from the largest, texts from the first, and goes back to the newest', () => {
  const newest = defaultPreferences().sort
  const cost = nextSort(newest, 'cost')

  expect(cost).toEqual({ id: 'cost', desc: true })
  expect(nextSort(cost, 'cost')).toEqual({ id: 'cost', desc: false })
  expect(nextSort({ id: 'cost', desc: false }, 'cost')).toEqual(newest)
  expect(nextSort(cost, 'model')).toEqual({ id: 'model', desc: false })
})

test('moves a column without losing one', () => {
  const order = [...columnIds]

  expect(moveColumn(order, 'cost', 'time')[0]).toBe('cost')
  expect(moveColumn(order, 'time', null).at(-1)).toBe('time')
  expect(moveColumn(order, 'kind', 'kind')).toEqual(order)
  expect(moveColumn(order, 'model', 'app').slice(0, 4)).toEqual(['time', 'kind', 'model', 'app'])
})

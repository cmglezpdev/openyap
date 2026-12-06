import { describe, expect, it } from 'vitest'
import { boxSelection, intersects, rectangle } from './box-select'

describe('selection rectangles', () => {
  it('normalizes a drag in every direction', () => {
    const expected = { left: 10, top: 20, right: 40, bottom: 60 }

    for (const [start, end] of [
      [
        { x: 10, y: 20 },
        { x: 40, y: 60 },
      ],
      [
        { x: 40, y: 60 },
        { x: 10, y: 20 },
      ],
      [
        { x: 10, y: 60 },
        { x: 40, y: 20 },
      ],
      [
        { x: 40, y: 20 },
        { x: 10, y: 60 },
      ],
    ] satisfies [{ x: number; y: number }, { x: number; y: number }][]) {
      expect(rectangle(start, end)).toEqual(expected)
    }
  })

  it('touches partial overlaps and containment, but not a shared edge or empty box', () => {
    const chip = { left: 10, top: 20, right: 40, bottom: 60 }

    expect(intersects({ left: 0, top: 0, right: 11, bottom: 21 }, chip)).toBe(true)
    expect(intersects({ left: 15, top: 25, right: 20, bottom: 30 }, chip)).toBe(true)
    expect(intersects({ left: 0, top: 0, right: 50, bottom: 70 }, chip)).toBe(true)
    expect(intersects({ left: 0, top: 0, right: 10, bottom: 20 }, chip)).toBe(false)
    expect(intersects({ left: 40, top: 25, right: 50, bottom: 30 }, chip)).toBe(false)
    expect(intersects({ left: 15, top: 25, right: 15, bottom: 25 }, chip)).toBe(false)
  })
})

describe('box selection', () => {
  it('replaces the selection with only touched words across sections', () => {
    expect(boxSelection(['Old'], ['Alpha', 'Beta', 'Work'], 'replace')).toEqual([
      'Alpha',
      'Beta',
      'Work',
    ])

    expect(boxSelection(['Old'], [], 'replace')).toEqual([])
  })

  it('adds touched words without duplicates', () => {
    expect(boxSelection(['Alpha', 'Old'], ['Alpha', 'Work', 'Work'], 'add')).toEqual([
      'Alpha',
      'Old',
      'Work',
    ])

    expect(boxSelection(['Old'], [], 'add')).toEqual(['Old'])
  })

  it('toggles against the initial selection on every update, including after shrinking', () => {
    const initial = ['Alpha', 'Old']

    expect(boxSelection(initial, ['Alpha', 'Work', 'Work'], 'toggle')).toEqual(['Old', 'Work'])
    expect(boxSelection(initial, ['Work'], 'toggle')).toEqual(['Alpha', 'Old', 'Work'])
    expect(boxSelection(initial, [], 'toggle')).toEqual(initial)
    expect(initial).toEqual(['Alpha', 'Old'])
  })
})

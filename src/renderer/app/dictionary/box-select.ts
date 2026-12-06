export type Point = { x: number; y: number }
export type Rectangle = { left: number; top: number; right: number; bottom: number }
export type BoxMode = 'replace' | 'add' | 'toggle'

export function rectangle(start: Point, end: Point): Rectangle {
  return {
    left: Math.min(start.x, end.x),
    top: Math.min(start.y, end.y),
    right: Math.max(start.x, end.x),
    bottom: Math.max(start.y, end.y),
  }
}

export function intersects(box: Rectangle, chip: Rectangle): boolean {
  return (
    box.left < box.right &&
    box.top < box.bottom &&
    box.left < chip.right &&
    box.right > chip.left &&
    box.top < chip.bottom &&
    box.bottom > chip.top
  )
}

export function boxSelection(
  initial: readonly string[],
  touched: readonly string[],
  mode: BoxMode,
): string[] {
  if (mode === 'replace') return [...new Set(touched)]
  if (mode === 'add') return [...new Set([...initial, ...touched])]

  const hits = new Set(touched)
  const previous = new Set(initial)

  return [...previous]
    .filter((word) => !hits.has(word))
    .concat([...hits].filter((word) => !previous.has(word)))
}

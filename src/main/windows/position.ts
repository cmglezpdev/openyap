import { pillWindowSize } from '@shared/pill'

type Rectangle = { x: number; y: number; width: number; height: number }

export const pillSize = pillWindowSize({ kind: 'idle' })

export function pillPosition(
  saved: { x: number; y: number } | null,
  areas: readonly Rectangle[],
  primary: Rectangle,
  size = pillSize,
) {
  const desired = saved ?? {
    x: Math.round(primary.x + (primary.width - size.width) / 2),
    y: primary.y + primary.height - size.height - 24,
  }

  const distance = (area: Rectangle): number => {
    const dx = Math.max(area.x - desired.x, 0, desired.x + size.width - area.x - area.width)
    const dy = Math.max(area.y - desired.y, 0, desired.y + size.height - area.y - area.height)

    return dx * dx + dy * dy
  }

  const nearest = areas.reduce(
    (best, area) => (distance(area) < distance(best) ? area : best),
    primary,
  )

  return {
    x: Math.round(Math.max(nearest.x, Math.min(desired.x, nearest.x + nearest.width - size.width))),
    y: Math.round(
      Math.max(nearest.y, Math.min(desired.y, nearest.y + nearest.height - size.height)),
    ),
  }
}

export function pillBoundsFromAnchor(
  anchor: { x: number; y: number },
  size: { width: number; height: number },
  areas: readonly Rectangle[],
  primary: Rectangle,
) {
  return {
    ...pillPosition(
      {
        x: anchor.x + (pillSize.width - size.width) / 2,
        y: anchor.y + pillSize.height - size.height,
      },
      areas,
      primary,
      size,
    ),
    width: size.width,
    height: size.height,
  }
}

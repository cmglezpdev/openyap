type Rectangle = { x: number; y: number; width: number; height: number }
export const pillSize = { width: 240, height: 64 }

export function pillPosition(saved: { x: number; y: number } | null, areas: readonly Rectangle[], primary: Rectangle) {
  const desired = saved ?? {
    x: Math.round(primary.x + (primary.width - pillSize.width) / 2),
    y: primary.y + primary.height - pillSize.height - 24,
  }
  const distance = (area: Rectangle): number => {
    const dx = Math.max(area.x - desired.x, 0, desired.x + pillSize.width - area.x - area.width)
    const dy = Math.max(area.y - desired.y, 0, desired.y + pillSize.height - area.y - area.height)
    return dx * dx + dy * dy
  }
  const nearest = areas.reduce((best, area) => distance(area) < distance(best) ? area : best, primary)
  return {
    x: Math.round(Math.max(nearest.x, Math.min(desired.x, nearest.x + nearest.width - pillSize.width))),
    y: Math.round(Math.max(nearest.y, Math.min(desired.y, nearest.y + nearest.height - pillSize.height))),
  }
}

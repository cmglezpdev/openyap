import type { Settings } from '@shared/settings'
import type { Notch, NotchLayout } from '@shared/pill'
import { notchFillet, notchWing, notchStripHeight, notchAnimationMargin } from '@shared/pill'
import { pillWindowSize, windowMargin } from '@shared/pill'

type Rectangle = { x: number; y: number; width: number; height: number }

export const pillSize = pillWindowSize({ kind: 'idle' })

// Distance from the bottom of the work area to the bottom edge of the capsule itself.
const capsuleBottomGap = 28

export function pillPosition(
  placement: Settings['pillPosition'],
  areas: readonly Rectangle[],
  primary: Rectangle,
  size = pillSize,
) {
  const desired =
    typeof placement === 'string'
      ? {
          x:
            placement === 'left'
              ? primary.x + capsuleBottomGap - windowMargin
              : placement === 'right'
                ? primary.x + primary.width - size.width - (capsuleBottomGap - windowMargin)
                : Math.round(primary.x + (primary.width - size.width) / 2),
          y: primary.y + primary.height - size.height - (capsuleBottomGap - windowMargin),
        }
      : placement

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

// The anchor of a window as it sits now, even when it was pushed in from the edge to fit its size.
export function anchorFromBounds(bounds: Rectangle) {
  return {
    x: bounds.x + Math.floor((bounds.width - pillSize.width) / 2),
    y: bounds.y + bounds.height - pillSize.height,
  }
}

// A window that must get smaller keeps its current size until the transition has played out, so
// the outgoing animation is never clipped. A window that must get larger grows at once.
export function sizeStep(
  current: { width: number; height: number },
  wanted: { width: number; height: number },
) {
  const now = {
    width: Math.max(current.width, wanted.width),
    height: Math.max(current.height, wanted.height),
  }

  return { now, later: now.width === wanted.width && now.height === wanted.height ? null : wanted }
}

export const notchWindowWidth = (layout: NotchLayout, summary: boolean, notch: Notch | null) =>
  Math.ceil((notch?.width ?? 0) + 2 * notchWing(layout, summary) + 2 * notchFillet)

// Centered on the camera, or on the display without one.
export function notchBounds({
  display,
  notch,
  width,
  contentHeight,
}: {
  display: Rectangle
  notch: Notch | null
  width: number
  contentHeight: number
}): Rectangle {
  return {
    x: Math.round(
      display.x + (notch ? notch.left + (notch.width - width) / 2 : (display.width - width) / 2),
    ),
    y: display.y,
    width,
    height: Math.ceil(
      Math.max(notch?.height ?? notchStripHeight, contentHeight) + notchAnimationMargin,
    ),
  }
}

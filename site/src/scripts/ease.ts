export function $(s: string, r: ParentNode = document): HTMLElement {
  const el = r.querySelector(s)

  if (!(el instanceof HTMLElement)) throw new Error(`Missing film element: ${s}`)

  return el
}

export const $$ = (s: string, r: ParentNode = document) =>
  Array.from(r.querySelectorAll<HTMLElement>(s))

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

export function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1,
    bx = 3 * (x2 - x1) - cx,
    ax = 1 - cx - bx

  const cy = 3 * y1,
    by = 3 * (y2 - y1) - cy,
    ay = 1 - cy - by

  const X = (t: number) => ((ax * t + bx) * t + cx) * t
  const Y = (t: number) => ((ay * t + by) * t + cy) * t
  const dX = (t: number) => (3 * ax * t + 2 * bx) * t + cx

  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1

    let t = x

    for (let i = 0; i < 8; i++) {
      const d = X(t) - x

      if (Math.abs(d) < 1e-5) break

      const s = dX(t)

      if (Math.abs(s) < 1e-6) break

      t -= d / s
    }

    return Y(t)
  }
}

// --out and an ease-in-out for the cursor and page scrolls.
export const E = {
  out: bezier(0.16, 1, 0.3, 1),
  io: bezier(0.55, 0, 0.25, 1),
  lin: (p: number) => p,
}

export function replay(el: Element | null, cls: string) {
  if (!el) return

  el.classList.remove(cls)
  void el.getBoundingClientRect()
  el.classList.add(cls)
}

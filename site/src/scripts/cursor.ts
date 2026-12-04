import type { Target } from './types'
import type { Film } from './film'
import { E, replay } from './ease'
import { ARROW } from './icons'

type MoveOptions = { at?: [number, number]; dx?: number; dy?: number; bend?: number }

export function rel(root: HTMLElement, el: Element) {
  const R = root.getBoundingClientRect()
  const r = el.getBoundingClientRect()
  const s = R.width && root.offsetWidth ? R.width / root.offsetWidth : 1

  return { x: (r.left - R.left) / s, y: (r.top - R.top) / s, w: r.width / s, h: r.height / s }
}

// The macOS pointer. One element per film root; each film keeps its own position.
export function makeCursor(film: Film) {
  const root = film.root
  let el = root.querySelector<HTMLElement>(':scope > .cursor')

  if (!el) {
    el = document.createElement('div')
    el.className = 'cursor'
    el.innerHTML = ARROW + '<i class="rip"></i>'
    root.appendChild(el)
  }

  const st = { x: 0, y: 0, x0: 0, y0: 0 }

  const put = () => {
    el.style.transform = `translate(${st.x - 4}px, ${st.y - 2.5}px)`
    root.onCursor?.(st.x, st.y)
  }

  film.reset(() => {
    st.x = st.x0
    st.y = st.y0
    el.classList.remove('down')
    put()
  })

  const resolve = (target: Target, o: MoveOptions) => {
    if (Array.isArray(target)) return { x: target[0], y: target[1] }

    const node = film.q(target)

    if (!node) return { x: st.x, y: st.y }

    const r = rel(root, node)
    const [ax, ay] = o.at || [0.5, 0.5]

    return { x: r.x + r.w * ax + (o.dx || 0), y: r.y + r.h * ay + (o.dy || 0) }
  }

  return {
    get x() {
      return st.x
    },
    get y() {
      return st.y
    },
    home(x: number, y: number) {
      st.x0 = x
      st.y0 = y

      return this
    },
    move(t0: number, dur: number, target: Target, o: MoveOptions = {}) {
      film.span<{ fx: number; fy: number; tx: number; ty: number }>(
        t0,
        t0 + dur,
        (p, it) => {
          if (!it.c) {
            const to = resolve(target, o)

            it.c = { fx: st.x, fy: st.y, tx: to.x, ty: to.y }
          }

          const c = it.c,
            dx = c.tx - c.fx,
            dy = c.ty - c.fy,
            len = Math.hypot(dx, dy) || 1

          const bend = Math.min(36, len * 0.1) * Math.sin(Math.PI * p) * (o.bend ?? 1)

          st.x = c.fx + dx * p + (-dy / len) * bend
          st.y = c.fy + dy * p + (dx / len) * bend
          put()
        },
        E.io,
      )

      return this
    },
    click(t: number, target: string | Element) {
      film.at(t, () => {
        el.classList.add('down')
        replay(el.querySelector('.rip'), 'go')
        film.q(target)?.classList.add('pressed')
      })

      film.at(t + 0.13, () => {
        el.classList.remove('down')
        film.q(target)?.classList.remove('pressed')
      })

      return this
    },
  }
}

import { $, E, clamp, reduced } from './ease'
import { frozen } from './mount'
import { NUM } from '../data/stats'

export const counters = Object.entries(NUM).map(([key, [to, f]]) => {
  const el = $(`[data-count=${key}]`)

  // A hidden copy of the final number keeps the width, so the label beside it never moves.
  el.innerHTML = `<span class="ghost">${f(to)}</span><span class="live">${f(to)}</span>`

  return { live: $('.live', el), to, f }
})

if (!reduced && !frozen) {
  counters.forEach((c) => (c.live.textContent = c.f(0)))

  new IntersectionObserver(
    (es, o) => {
      if (!es.some((e) => e.isIntersecting)) return

      o.disconnect()

      const t0 = performance.now()

      const step = (now: number) => {
        const k = E.out(clamp((now - t0) / 1800))

        counters.forEach((c) => (c.live.textContent = c.f(c.to * k)))
        if (k < 1) requestAnimationFrame(step)
      }

      requestAnimationFrame(step)
    },
    { threshold: 0.35 },
  ).observe($('.numbers'))
}

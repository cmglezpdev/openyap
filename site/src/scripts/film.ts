import type { Beat, FilmRoot } from './types'
import { reduced, E } from './ease'
import { makeCursor } from './cursor'

type Cue = { t0: number; t1: number; fn: (p: number) => void; done?: boolean; clear: () => void }

export class Film {
  id: string
  root: FilmRoot
  dur: number
  opts: { loop?: boolean; cursor?: boolean; instantLoop?: boolean }
  items: Cue[] = []
  resets: ((instant: boolean) => void)[] = []
  t = 0
  playing = false
  raf = 0
  ticks: ((t: number) => void)[] = []
  loop: boolean
  cur: ReturnType<typeof makeCursor>
  beats: Beat[] = []
  filmAt = 0

  constructor(
    id: string,
    root: FilmRoot,
    dur: number,
    opts: { loop?: boolean; cursor?: boolean; instantLoop?: boolean } = {},
  ) {
    this.id = id
    this.root = root
    this.dur = dur
    this.opts = opts
    this.loop = opts.loop !== false
    this.cur = makeCursor(this)
    if (opts.cursor === false) this.root.querySelector(':scope > .cursor')?.remove()
  }

  at(t: number, fn: () => void) {
    this.items.push({ t0: t, t1: t, fn: () => fn(), clear: () => {} })

    return this
  }

  span<Cache = never>(
    t0: number,
    t1: number,
    fn: (p: number, it: { c?: Cache }, raw: number) => void,
    e = E.out,
  ) {
    const item: { c?: Cache } = {}

    this.items.push({
      t0,
      t1,
      fn: (p) => fn(e(p), item, p),
      clear: () => {
        item.c = undefined
      },
    })

    return this
  }

  reset(fn: (instant: boolean) => void) {
    this.resets.push(fn)

    return this
  }

  ready() {
    this.items.sort((a, b) => a.t0 - b.t0)

    return this
  }

  render(t: number) {
    for (const it of this.items) {
      if (it.t0 > t) break
      if (it.done) continue
      if (t >= it.t1) {
        it.fn(1)
        it.done = true
      } else it.fn((t - it.t0) / (it.t1 - it.t0))
    }

    this.t = t
    for (const f of this.ticks) f(t)
  }

  seek(t: number, instant = true) {
    for (const it of this.items) {
      it.done = false
      it.clear()
    }

    if (instant) this.root.classList.add('instant')

    for (const f of this.resets) f(instant)
    this.render(t)

    if (instant) {
      void this.root.offsetWidth
      this.root.classList.remove('instant')
    }
  }

  play() {
    if (this.playing || reduced) return

    this.playing = true

    let last = performance.now()

    const step = (now: number) => {
      if (!this.playing) return

      const dt = Math.min(0.1, (now - last) / 1000)

      last = now

      const t = this.t + dt

      if (t >= this.dur) {
        if (this.loop) this.seek(0, !!this.opts.instantLoop)
        else {
          this.render(this.dur)
          this.playing = false

          return
        }
      } else this.render(t)

      this.raf = requestAnimationFrame(step)
    }

    this.raf = requestAnimationFrame(step)
  }

  pause() {
    this.playing = false
    cancelAnimationFrame(this.raf)
  }

  /* Helpers that every film uses. */
  type(t0: number, target: HTMLElement | (() => HTMLElement), text: string, cps = 14) {
    const len = text.length

    return this.span(
      t0,
      t0 + len / cps,
      (_, __, p) => {
        const el = typeof target === 'function' ? target() : target

        el.textContent = text.slice(0, Math.round(p * len))
      },
      E.lin,
    )
  }

  hover(t: number, sel: string | Element, on = true) {
    return this.at(t, () => this.q(sel)?.classList.toggle('hover', on))
  }

  q(sel: string | Element) {
    return typeof sel === 'string' ? this.root.querySelector(sel) : sel
  }
}

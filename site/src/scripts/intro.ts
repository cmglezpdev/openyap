import { hero, heroSync, params, frozen, frozenT, setHeroGate } from './mount'
import { $, $$ } from './ease'
import { reduced, E } from './ease'
import { Film } from './film'
import { makePill } from './pill'

export class Say {
  el: HTMLElement
  p = ''
  constructor(el: HTMLElement, script: string) {
    this.el = el

    let n = 0

    // A word that goes carries its own space, and so does a correction, so no state shows two spaces.
    const tok = (w: string, last: boolean) => {
      const sp = last ? '' : ' '

      if (/^\[.*\]$/.test(w))
        return `<span class="d" style="--n:${n++}"><s>${w.slice(1, -1)}</s> </span>`
      if (w.includes('>')) {
        const [a, b] = w.split('>')
        const i = n++

        return `<span class="d" style="--n:${i}"><s>${a}</s>${sp}</span><span class="i" style="--n:${i}"><b>${b}</b>${sp}</span>`
      }
      if (w.includes('+')) {
        const [a, b] = w.split('+')

        return `${a}<span class="i" style="--n:${n++}"><b>${b}</b></span>${sp}`
      }

      return w + sp
    }

    const lines = script.split(' / ').map((l, i) => {
      const ws = l.split(' ')

      return `<span class="say-line${i ? ' soft' : ''}">${ws.map((w, k) => tok(w, k === ws.length - 1)).join('')}</span>`
    })

    el.classList.add('say')
    el.setAttribute('aria-label', (el.textContent ?? '').trim())
    el.innerHTML = `<span class="say-caret"></span><span class="say-text" aria-hidden="true">${lines.join('')}</span>`
    this.measure()
    this.set('done')
  }

  measure() {
    this.el.classList.add('measuring')
    for (const x of $$('.d, .i', this.el))
      x.style.setProperty('--w', `${Math.ceil(x.scrollWidth) + 1}px`)
    this.el.classList.remove('measuring')
  }

  // Widest line in the clean text, and in the marked text (raw words and corrections side by side).
  widths() {
    const w = (c: string) => {
      this.el.classList.add(c)

      const v = Math.max(...$$('.say-line', this.el).map((l) => l.offsetWidth))

      this.el.classList.remove(c)

      return v
    }

    return { clean: w('m-clean'), marked: w('measuring') }
  }

  set(phase: string) {
    if (this.p === phase) return

    this.p = phase
    this.el.dataset.phase = phase
  }
}

export const HERO_SAY = '[so] [um] stop>Stop [like] typing+. / [uh] talk>Talk into any app+.'

export const heroEl = $('.hero'),
  headEl = $('h1.head'),
  zone = $('.say-zone')

export const sayPill = makePill(zone)

sayPill.hide(true)

export const say = new Say(headEl, HERO_SAY)

$$('.lead-col > :not(h1)').forEach((el, i) => el.style.setProperty('--k', String(i)))

export const holdHero = () => {
  setHeroGate(false)
  hero.pause()
  hero.seek(0.45)
}

export const releaseHero = () => {
  setHeroGate(true)
  heroSync()
}

// Where the headline sits while it is dictated, as a transform of its final place in the column.
export function placeIntro() {
  if (!heroEl.classList.contains('intro')) return

  const { clean, marked } = say.widths()

  // Measure without the headline's transform transition, or a resize mid-intro reads a moving box.
  heroEl.classList.add('instant')
  headEl.style.transform = 'none'

  const r = headEl.getBoundingClientRect()

  headEl.style.transform = ''
  void headEl.offsetWidth
  heroEl.classList.remove('instant')

  const H = headEl.offsetHeight,
    top = 58,
    gut = innerWidth < 900 ? 16 : 40

  // Big on a wide screen; on a phone it shrinks until the marked text fits.
  const s = Math.max(
    0.5,
    Math.min(
      1.8,
      (innerWidth / 2 - gut) / Math.max(1, marked - clean / 2),
      (innerWidth - 2 * gut) / marked,
      (innerHeight - top - 170) / H,
    ),
  )

  const left = Math.max(
    gut,
    Math.min(innerWidth / 2 - (s * clean) / 2, innerWidth - gut - s * marked),
  )

  const y = top + (innerHeight - top) / 2 - 36 - (s * H) / 2

  heroEl.style.setProperty('--hx', `${left - r.left}px`)
  heroEl.style.setProperty('--hy', `${y - r.top}px`)
  heroEl.style.setProperty('--hs', String(s))
  zone.style.setProperty('--px', `${left + (s * clean) / 2}px`)
  zone.style.setProperty('--py', `${y + s * H + 30}px`)
}

// Record, transcribe, paste the raw words, strike, correct, collapse. Clean by 2 s, into the column at 2.45 s, film at 2.95 s.
export const intro = new Film('intro', heroEl, 3.2, { loop: false, cursor: false })

intro.filmAt = 2.95

intro.reset(() => {
  heroEl.classList.add('intro')
  placeIntro()
  say.set('empty')
  sayPill.reset()
  sayPill.hide(true)
  holdHero()
})

intro.at(0.02, () => sayPill.hide(false))
intro.at(0.08, () => sayPill.set('recording'))
intro.span(0.08, 0.72, (_, __, p) => sayPill.levels(2.05 + p * 1.1, 1.25), E.lin)
intro.at(0.72, () => sayPill.set('transcribing'))

intro.at(0.98, () => {
  sayPill.set('cleaning')
  say.set('raw')
})

intro.at(1.2, () => say.set('mark'))
intro.at(1.42, () => sayPill.set('pasting'))
intro.at(1.55, () => say.set('clean'))
intro.at(1.8, () => sayPill.set('idle'))
intro.at(2.15, () => sayPill.hide(true))
intro.at(2.45, () => heroEl.classList.remove('intro'))
intro.at(intro.filmAt, releaseHero)
intro.at(3.15, () => say.set('done'))
intro.ready()

// A visit within SKIP_INTRO_FOR of the last intro opens on the final frame. #intro always replays it.
// 0 plays it on every visit. Set it to 7 * 864e5 to skip it for a week.
export const SEEN = 'openyap.landing.introSeen',
  SKIP_INTRO_FOR = 0

export const seenIntro = () => {
  try {
    return Date.now() - Number(localStorage.getItem(SEEN) || 0) < SKIP_INTRO_FOR
  } catch {
    return false
  }
}

export const markIntro = () => {
  try {
    localStorage.setItem(SEEN, String(Date.now()))
  } catch {}
}

export const finishIntro = () => {
  if (!intro.playing) return

  const html = document.documentElement

  intro.pause()
  html.classList.add('instant')
  intro.seek(intro.dur)
  void html.offsetWidth
  html.classList.remove('instant')
}

if (reduced || frozen === 'hero') releaseHero()
else if (frozen === 'intro') {
  intro.seek(frozenT)
  if (frozenT >= intro.filmAt) hero.seek(0.45 + frozenT - intro.filmAt)
} else if (scrollY > 120 || (seenIntro() && !params.has('intro'))) intro.seek(intro.dur)
else {
  markIntro()
  intro.seek(0)
  intro.play()
}

// Any gesture during the intro finishes it at once: scroll, wheel, touch, click or a key.
addEventListener(
  'scroll',
  () => {
    if (scrollY > 80) finishIntro()
  },
  { passive: true },
)

for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
  addEventListener(type, finishIntro, { passive: true })

addEventListener('resize', () => {
  say.measure()
  placeIntro()
})

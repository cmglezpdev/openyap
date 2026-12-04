import { Film } from './film'
import { $, $$ } from './ease'
import { reduced } from './ease'
import { chapterFilm } from './films/chapters'
import { heroFilm } from './films/hero'
import { makeStage } from './stage'

export function fit(box: HTMLElement) {
  const w = Number(box.dataset.w),
    h = Number(box.dataset.h)

  const film = $(':scope > .film', box)
  let s = box.clientWidth / w

  if (box.dataset.maxh) s = Math.min(s, (innerHeight - +box.dataset.maxh) / h)

  film.style.transform = `scale(${s})`
  film.style.left = Math.max(0, (box.clientWidth - w * s) / 2) + 'px'
  box.style.height = h * s + 'px'
}

export function filmRoot(box: HTMLElement, cls: string) {
  const el = document.createElement('div')

  el.className = 'film ' + cls
  // The films are pictures of the app: their buttons must not take focus or reach screen readers.
  el.inert = true
  el.style.width = box.dataset.w + 'px'
  el.style.height = box.dataset.h + 'px'
  box.appendChild(el)
  fit(box)
  new ResizeObserver(() => fit(box)).observe(box)

  return el
}

export function captions(
  f: Film,
  beatsEl: HTMLElement | null,
  barEl: HTMLElement | null,
  list: HTMLElement | null = null,
) {
  if (list) list.innerHTML = f.beats.map(([, t]) => `<li>${t}</li>`).join('')

  f.ticks.push((t) => {
    let now = 0

    f.beats.forEach(([at], i) => {
      if (t >= at) now = i
    })

    if (list)
      $$('li', list).forEach((li, i) => {
        li.classList.toggle('now', i === now)
        li.classList.toggle('done', i < now)
      })
    if (beatsEl && beatsEl.textContent !== f.beats[now][1]) beatsEl.textContent = f.beats[now][1]
    if (barEl) barEl.style.width = (t / f.dur) * 100 + '%'
  })
}

export const params = new URLSearchParams(
  (location.hash.slice(1) || '') + '&' + location.search.slice(1),
)

export let frozen = params.get('film')
export const frozenT = parseFloat(params.get('t') || '0')
export const films: Record<string, Film> = {}

// Hero
export const hero = heroFilm(filmRoot($('#hero-fit'), 'mac'))

films.hero = hero
captions(hero, $('#hero-beat'), $('#hero-bar'))
hero.seek(frozen === 'hero' ? frozenT : reduced ? 22.5 : 0)

// The hero film plays while it is in view, once the headline lets it (heroGate).
export let heroGate = true,
  heroSeen = false

export function heroSync() {
  if (reduced || frozen === 'hero' || frozen === 'intro') return
  if (heroGate && heroSeen) hero.play()
  else hero.pause()
}

new IntersectionObserver(
  ([e]) => {
    heroSeen = e.isIntersecting
    heroSync()
  },
  { threshold: 0.25 },
).observe($('#hero-fit'))

// Chapters. Wide windows share one sticky stage; narrow ones give each chapter its own film.
// Each layout mounts the first time the window matches it, so resizing across 900px keeps working.
const narrowQuery = matchMedia('(max-width: 900px)')
const chaps = $$('.chap')
const frozenChap = () => !!frozen && chaps.some((ch) => ch.dataset.film === frozen)

function mountStage() {
  const box = $('#stage-fit')

  box.dataset.maxh = '110'

  const S = makeStage(filmRoot(box, 'stage'))
  const chapterFilms: Film[] = []
  let active = -1

  chaps.forEach((ch) => {
    const f = chapterFilm(ch.dataset.film ?? '', S)

    captions(f, null, $('.prog i', ch), $('.beats', ch))
    chapterFilms.push(f)
    films[f.id] = f
  })

  let stageVisible = false
  const playing = () => stageVisible && !narrowQuery.matches

  const activate = (i: number) => {
    if (i === active) return

    chapterFilms[active]?.pause()
    chaps.forEach((ch, k) => ch.classList.toggle('active', k === i))
    active = i

    const f = chapterFilms[i]

    if (reduced) {
      f.seek(f.dur - 0.01)

      return
    }

    f.seek(0, false)
    if (playing()) f.play()
  }

  chapterFilms[0].seek(reduced ? chapterFilms[0].dur - 0.01 : 0)

  // The chapter whose text is nearest the middle of the window drives the stage.
  let queued = false

  const pick = () => {
    queued = false
    if (frozenChap() || narrowQuery.matches) return

    const mid = innerHeight / 2

    let best = 0,
      gap = Infinity

    chaps.forEach((ch, i) => {
      const a = $('.num', ch).getBoundingClientRect(),
        b = $('.prog', ch).getBoundingClientRect()

      const d = Math.abs((a.top + b.bottom) / 2 - mid)

      if (d < gap) {
        gap = d
        best = i
      }
    })

    activate(best)
  }

  const sync = () => {
    const f = chapterFilms[active]

    if (!f || frozenChap() || reduced) return
    if (playing()) f.play()
    else f.pause()
  }

  addEventListener(
    'scroll',
    () => {
      if (!queued) {
        queued = true
        requestAnimationFrame(pick)
      }
    },
    { passive: true },
  )

  addEventListener('resize', pick)
  narrowQuery.addEventListener('change', sync)

  new IntersectionObserver(([e]) => {
    stageVisible = e.isIntersecting
    sync()
  }).observe($('#chapters'))

  pick()

  if (frozenChap()) {
    const i = chaps.findIndex((ch) => ch.dataset.film === frozen)

    if (i >= 0) {
      document.documentElement.style.scrollBehavior = 'auto'
      chaps[i].scrollIntoView({ block: 'center' })
      chaps.forEach((ch, k) => ch.classList.toggle('active', k === i))
      active = i
      chapterFilms[i].seek(frozenT)
    }
  }
}

// On wide windows an inline film sits in a display:none box, so its observer keeps it paused.
function mountInline() {
  chaps.forEach((ch) => {
    const box = document.createElement('div')

    box.className = 'fit'
    box.dataset.w = '1024'
    box.dataset.h = '736'
    $('.inline', ch).appendChild(box)

    const S = makeStage(filmRoot(box, 'stage'))
    const f = chapterFilm(ch.dataset.film ?? '', S)

    captions(f, null, $('.prog i', ch), $('.beats', ch))
    films[f.id] = f

    if (frozen === f.id) {
      f.seek(frozenT)

      return
    }

    f.seek(reduced ? f.dur - 0.01 : 0)
    if (!reduced)
      new IntersectionObserver(
        ([e]) => (e.isIntersecting ? (f.seek(0, false), f.play()) : f.pause()),
        { threshold: 0.45 },
      ).observe(box)
  })
}

const mounted = new Set<'wide' | 'narrow'>()

function mountLayout() {
  const layout = narrowQuery.matches ? 'narrow' : 'wide'

  if (mounted.has(layout)) return

  mounted.add(layout)
  if (layout === 'wide') mountStage()
  else mountInline()
}

mountLayout()
narrowQuery.addEventListener('change', mountLayout)

export function setHeroGate(on: boolean) {
  heroGate = on
}

import { requestDate, stats as RAW } from '../../data/stats'
import type { FilmRoot, Metric, Range } from '../types'
import type { Totals } from '../../data/stats'
import { $, $$ } from '../ease'

import { clamp, lerp, E, replay } from '../ease'
import { I, logo } from '../icons'
import { Film } from '../film'
import { rel } from '../cursor'
import { seg, fixSegs } from './shared'
import { fmt, MON, keyOf, short, DATA, rangeView, METRIC, ticksFor } from '../../data/stats'

export const MODEL_NAMES: Record<string, string> = {
  'openai/gpt-4o-mini-transcribe': 'GPT-4o mini Transcribe',
  'google/gemini-2.5-flash-lite': 'Gemini 2.5 Flash Lite',
  'openai/gpt-4o-transcribe': 'GPT-4o Transcribe',
  'anthropic/claude-haiku-5.5': 'Claude Haiku 5.5',
  'openai/gpt-5-nano': 'GPT-5 nano',
  'openai/whisper-1': 'Whisper',
  'openai/gpt-oss-120b': 'gpt-oss-120b',
  'whisper-large-v3-turbo': 'Whisper Large v3 Turbo',
  'assemblyai/universal-2': 'Universal 2',
  'gemma4:12b': 'Gemma 4 12B',
  'fish-audio/transcribe-2-pro': 'Transcribe 2 Pro',
}

export const REQUESTS: [string, string, string, number, number, number][] = [
  ['6:41 PM', 'openai/gpt-4o-mini-transcribe', 'Speech', 112, 3120, 0.0019],
  ['6:41 PM', 'google/gemini-2.5-flash-lite', 'Cleanup', 108, 940, 0.0002],
  ['6:12 PM', 'openai/gpt-4o-mini-transcribe', 'Speech', 46, 2480, 0.0008],
  ['6:12 PM', 'google/gemini-2.5-flash-lite', 'Cleanup', 44, 810, 0.0001],
  ['5:58 PM', 'openai/gpt-4o-mini-transcribe', 'Speech', 203, 4260, 0.0034],
  ['5:58 PM', 'google/gemini-2.5-flash-lite', 'Cleanup', 197, 1120, 0.0003],
  ['5:31 PM', 'openai/gpt-4o-mini-transcribe', 'Speech', 71, 2710, 0.0012],
]

const metrics: Metric[] = ['words', 'minutes', 'requests', 'cost']

export function analyticsHTML() {
  const opt = (m: Metric) =>
    `<button class="mopt" data-m="${m}"><span class="lab">${I(METRIC[m].icon)}${METRIC[m].label}<span class="delta"></span></span><span class="row"><span class="total">0</span><span class="spark"></span></span><span class="note"></span></button>`

  const models = [...RAW.models].sort((a, b) => b.words - a.words)
  const max = models[0]?.words || 1

  return `<div class="agrid">
    <div class="card a-over">
      <div class="mstrip"><span class="mk"></span>${metrics.map(opt).join('')}</div>
      <div class="chart-wrap">
        <div class="chart-head"><div class="ctitle"><span class="ct"></span><span class="sub"></span></div><span class="useg"></span></div>
        <div class="chart"><div class="grid"></div><div class="bars"></div><div class="xls"></div></div>
      </div>
      <div class="ctip"></div>
    </div>
    <div class="card a-act">
      <div class="panel-h"><div><span style="font-weight:500">Activity</span><span class="note">${fmt.int(DATA.all.words)} words in the last 12 months</span></div>${seg(
        [
          ['w', 'Words'],
          ['d', 'Dictations'],
          ['m', 'Minutes'],
        ],
        'w',
      )}</div>
      <div class="panel-b">${calendarHTML()}
        <dl class="stats6">
          <div><dt>Current streak</dt><dd>${DATA.current} <small>days</small></dd><dd>up to today</dd></div>
          <div><dt>Longest streak</dt><dd>${DATA.longest} <small>days</small></dd><dd>all time</dd></div>
          <div><dt>Active days</dt><dd>${DATA.active} <small>days</small></dd><dd>last 12 months</dd></div>
          <div><dt>Best day</dt><dd>${short(DATA.best.date)}</dd><dd>${fmt.int(DATA.best.words)} words</dd></div>
          <div><dt>Words per minute</dt><dd>${RAW.totals.wordsPerMinute}</dd><dd>all time</dd></div>
          <div><dt>Median latency</dt><dd>${fmt.fixed(DATA.medianMs / 1000, 2)} <small>s</small></dd><dd>all time</dd></div>
        </dl>
      </div>
    </div>
    <div class="card a-models">
      <div class="panel-h"><span style="font-weight:500">Models</span></div>
      <div class="panel-b"><div class="blist">
        <div class="bh"><span>Model</span><span class="bval">Requests</span><span class="bval">Latency</span><span class="bval main">Words</span></div>
        ${models.map((m) => `<div class="bitem" data-id="${m.model}">${logo(m.model)}<span class="nm"><b>${MODEL_NAMES[m.model] || m.model}</b><small>${m.model}</small></span><span class="bval">${fmt.int(m.requests)}</span><span class="bval">${fmt.latency(m.avgMs)}</span><span class="bval main">${fmt.int(m.words)}</span><span class="track"><i data-share="${m.words / max}"></i></span></div>`).join('')}
      </div></div>
    </div>
    <div class="card a-req">
      <div class="panel-h" style="padding-bottom:10px"><span style="font-weight:500">Requests<span class="note">${fmt.int(DATA.all.requests)} requests</span></span><span class="search" style="flex:0 0 220px;height:28px">${I('search')}Search the text</span></div>
      <table class="tbl"><thead><tr><th>Time</th><th>Model</th><th>Kind</th><th class="r">Words</th><th class="r">Latency</th><th class="r">Cost</th></tr></thead><tbody>
        ${REQUESTS.map(([t, m, k, w, ms, c]) => `<tr><td class="mut">${requestDate}, ${t}</td><td><span class="m">${logo(m)}${MODEL_NAMES[m]}</span></td><td><span class="badge secondary">${k}</span></td><td class="r">${w}</td><td class="r mut">${fmt.latency(ms)}</td><td class="r">${fmt.money(c)}</td></tr>`).join('')}
      </tbody></table>
    </div>
  </div>`
}

export function calendarHTML() {
  const { days, last } = DATA
  const byKey = new Map(days.map((d) => [d.key, d]))
  const end = new Date(last)

  end.setUTCDate(end.getUTCDate() + (6 - ((end.getUTCDay() + 6) % 7)))

  const start = new Date(end)

  start.setUTCDate(start.getUTCDate() - 53 * 7 + 1)

  const words = days
    .map((d) => d.words)
    .filter(Boolean)
    .sort((a, b) => a - b)

  const q = [0.2, 0.4, 0.6, 0.8].map((p) => words[Math.floor(p * (words.length - 1))])

  let cells = '',
    months = '',
    lastMonth = -1

  for (let w = 0, d = new Date(start); w < 53; w++) {
    for (let r = 0; r < 7; r++, d.setUTCDate(d.getUTCDate() + 1)) {
      if (r === 0 && d.getUTCMonth() !== lastMonth && d.getUTCDate() <= 7) {
        if (w < 51) months += `<span style="left:${(w / 53) * 100}%">${MON[d.getUTCMonth()]}</span>`

        lastMonth = d.getUTCMonth()
      }

      const day = byKey.get(keyOf(d))
      const future = d > last
      const lvl = !day || !day.words ? '' : 'l' + (1 + q.filter((x) => day.words > x).length)

      cells += `<i class="${future ? 'x' : lvl}"></i>`
    }
  }

  return `<div class="cal"><div class="months">${months}</div><div class="days"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span>Sun</span></div><div class="cells" style="grid-template-columns:repeat(53,minmax(0,1fr))">${cells}</div></div>`
}

export function makeAnalytics(app: HTMLElement) {
  const page = $('[data-page=analytics]', app)

  page.innerHTML = analyticsHTML()

  const chart = $('.chart', page),
    bars = $('.bars', chart),
    grid = $('.grid', chart),
    xls = $('.xls', chart),
    tip = $('.ctip', page)

  const strip = $('.mstrip', page),
    rangePop = $('.range-pop', app),
    rpLabel = $('.rp-btn .rp-l', app)

  const A: {
    view: ReturnType<typeof rangeView>
    metric: Metric
    heights: number[]
    hovered: number
    tipShown: boolean
    shown: Partial<Totals>
    top: number
    aw: number
    slot: number
    goal: number[]
  } = {
    view: rangeView('30d'),
    metric: 'words',
    heights: [],
    hovered: -1,
    tipShown: false,
    shown: {},
    top: 1,
    aw: 0,
    slot: 0,
    goal: [],
  }

  const targets = () => A.view.buckets.map((b) => b.totals[A.metric] || 0)

  function axis() {
    const vals = targets()
    const integer = METRIC[A.metric].int
    const ticks = ticksFor(Math.max(0, ...vals), integer)
    const top = ticks.at(-1) || 1
    const labels = ticks.map((v) => METRIC[A.metric].axis(v, ticks[1] ?? 1))
    const aw = Math.max(22, ...labels.map((l) => l.length * 6.3)) + 10

    grid.innerHTML = ticks
      .map(
        (v, i) =>
          `<i style="top:${180 - (v / top) * 180}px;left:${aw}px"></i><b style="top:${180 - (v / top) * 180}px">${labels[i]}</b>`,
      )
      .join('')

    A.top = top
    A.aw = aw

    return vals.map((v) => (v / top) * 180)
  }

  function layout() {
    const W = chart.offsetWidth || 748
    const n = A.view.buckets.length
    const plot = W - A.aw
    const slot = plot / n
    const bw = Math.min(22, slot * 0.88)

    bars.style.left = A.aw + 'px'
    bars.style.width = plot + 'px'

    $$('.bar', bars).forEach((b, i) => {
      b.style.left = i * slot + (slot - bw) / 2 + 'px'
      b.style.width = bw + 'px'
    })

    const every = Math.ceil(n / Math.max(2, Math.floor(plot / 68)))

    xls.innerHTML = A.view.buckets
      .map((b, i) =>
        (n - 1 - i) % every
          ? ''
          : `<span class="xl" style="left:${Math.min(Math.max(A.aw + i * slot + slot / 2, A.aw + b.tick.length * 3.2), W - b.tick.length * 3.2)}px">${b.tick}</span>`,
      )
      .join('')

    A.slot = slot
  }

  function setHeights(hs: number[]) {
    A.heights = hs

    $$('.bar', bars).forEach((b, i) => {
      const empty = !targets()[i]

      b.classList.toggle('empty', empty)
      b.style.height = Math.max(3, hs[i]) + 'px'
    })
  }

  function strips(p = 1, from: Partial<Totals> | null = null) {
    for (const m of metrics) {
      const o = $(`.mopt[data-m=${m}]`, strip)
      const to = A.view.totals[m]
      const a = from?.[m] ?? 0
      const v = lerp(a, to, p)

      $('.total', o).innerHTML = METRIC[m].html(METRIC[m].int ? Math.round(v) : v)
    }
  }

  function notes() {
    const T = A.view.totals
    const set = (m: Metric, t: string) => ($(`.mopt[data-m=${m}] .note`, strip).textContent = t)

    set('words', fmt.int(T.dictations) + ' dictations')

    set(
      'minutes',
      T.minutes ? fmt.clock((T.minutes * 60) / T.dictations) + ' per dictation' : 'Not recorded',
    )

    set('requests', `${fmt.int(T.speech)} speech, ${fmt.int(T.cleanup)} cleanup`)
    set('cost', fmt.money(T.cost / T.dictations) + ' per dictation')

    for (const m of metrics) {
      const d = $(`.mopt[data-m=${m}] .delta`, strip)
      const before = A.view.before?.[m]

      if (!before) {
        d.innerHTML = ''
        continue
      }

      const r = T[m] / before - 1

      d.innerHTML = I(r >= 0 ? 'up' : 'down') + fmt.pct(Math.abs(r))
    }

    for (const m of metrics) {
      const vals = A.view.buckets.map((b) => b.totals[m] || 0).slice(-30)
      const max = Math.max(...vals, 0) || 1

      $(`.mopt[data-m=${m}] .spark`, strip).innerHTML = vals
        .map(
          (v) =>
            `<i style="height:${v ? Math.max(8, (v / max) * 100) + '%' : '2px'}${v ? '' : ';opacity:.5'}"></i>`,
        )
        .join('')
    }
  }

  function title() {
    const ct = $('.ct', page)

    ct.textContent = `${METRIC[A.metric].label} by ${A.view.unit}`
    replay(ct, 'xfade')
    $('.sub', page).textContent = A.view.range === 'all' ? 'First request ' + short(DATA.first) : ''
  }

  function marker() {
    const o = $(`.mopt[data-m=${A.metric}]`, strip)

    $$('.mopt', strip).forEach((x) => x.classList.toggle('on', x === o))

    const mk = $('.mk', strip)

    if (o.offsetWidth) {
      mk.style.left = o.offsetLeft + 'px'
      mk.style.width = o.offsetWidth + 'px'
    }
  }

  // Rebuilds the bars for a range. They start at the base line and grow in.
  function range(r: Range) {
    A.view = rangeView(r)
    hover(-1)
    bars.innerHTML = A.view.buckets.map((_, i) => `<i class="bar" data-i="${i}"></i>`).join('')
    A.goal = axis()
    layout()
    setHeights(A.goal.map(() => 3))

    const useg = $('.useg', page)

    useg.innerHTML = seg(
      A.view.units.map((u) => [u.toLowerCase(), u]),
      A.view.unit,
    )

    fixSegs(useg)
    notes()
    title()
    rpLabel.textContent = A.view.label
    replay(rpLabel, 'animate-title')
    for (const b of $$('button', rangePop))
      b.setAttribute('aria-pressed', String(b.dataset.r === r))
  }

  function metric_(m: Metric) {
    A.metric = m
    hover(-1)
    A.goal = axis()
    marker()
    title()
  }

  function reset() {
    page.scrollTop = 0
    A.metric = 'words'
    range('30d')
    strips(0)
    marker()
    pop(false)
    $$('.bitem .track i', page).forEach((i) => (i.style.width = '0'))
    $$('.hover', page).forEach((h) => h.classList.remove('hover'))
    $('.blist', page).classList.remove('hovering')
    $$('.tbl tbody tr', page).forEach((r) => (r.style.opacity = '0'))
  }

  function relayout() {
    if (A.view) {
      layout()
      marker()
      fixSegs(page)
    }
  }

  // Film helpers
  function grow(film: Film, t0: number, from = 'zero') {
    film.span<{ from: number[]; to: number[] }>(
      t0,
      t0 + 0.76,
      (_, it, p) => {
        if (!it.c)
          it.c = {
            from: from === 'zero' ? A.goal.map(() => 3) : A.heights.slice(),
            to: A.goal.slice(),
          }

        const cache = it.c

        const n = cache.to.length,
          el = p * 0.76

        setHeights(
          cache.to.map((to, i) =>
            lerp(cache.from[i] ?? 3, to, E.out(clamp((el - (i / n) * 0.22) / 0.52))),
          ),
        )
      },
      E.lin,
    )
  }

  function count(film: Film, t0: number, t1: number, fromPrev = false) {
    film.span<{ from: Partial<Totals> | null }>(t0, t1, (p, it) => {
      if (!it.c) it.c = { from: fromPrev ? { ...A.shown } : null }

      strips(p, it.c.from)
      if (p >= 1) A.shown = { ...A.view.totals }
    })
  }

  function hover(i: number) {
    $$('.bar.on', bars).forEach((b) => b.classList.remove('on'))
    chart.classList.toggle('dim', i >= 0)
    A.hovered = i

    if (i < 0) {
      tip.classList.remove('on')
      A.tipShown = false

      return
    }

    const bar = $(`.bar[data-i="${i}"]`, bars)

    bar.classList.add('on')

    const b = A.view.buckets[i]

    const rows = metrics
      .filter((k) => k !== A.metric && b.totals[k])
      .map((k) => `<div><dt>${METRIC[k].label}</dt><dd>${METRIC[k].short(b.totals[k])}</dd></div>`)
      .join('')

    const v = b.totals[A.metric]

    tip.innerHTML = `<b>${v ? METRIC[A.metric].text(v) : 'Not recorded'}</b><span>${b.label}</span>${rows ? `<dl>${rows}</dl>` : ''}`

    const card = $('.a-over', page)

    const x =
      chart.offsetLeft +
      parseFloat(bars.style.left) +
      parseFloat(bar.style.left) +
      parseFloat(bar.style.width) / 2

    const top = chart.offsetTop + 180 - Math.max(3, A.heights[i] || 3)

    const w = tip.offsetWidth,
      h = tip.offsetHeight

    const left = Math.max(8, Math.min(x - w / 2, card.offsetWidth - w - 8))
    const y = top - h - 8 < 8 ? top + 8 : top - h - 8

    if (!A.tipShown) {
      tip.style.transition = 'none'
      tip.style.transform = `translate(${left}px,${y}px)`
      void tip.offsetWidth
      tip.style.transition = ''
    } else tip.style.transform = `translate(${left}px,${y}px)`

    tip.classList.add('on')
    A.tipShown = true
  }

  function track(root: FilmRoot, on: boolean) {
    root.onCursor = on
      ? (x) => {
          const r = rel(root, bars)

          if (!r.w) return

          const i = Math.floor(((x - r.x) / r.w) * A.view.buckets.length)
          const j = clamp(i, 0, A.view.buckets.length - 1)

          if (j !== A.hovered) hover(j)
        }
      : null
  }

  function pop(open: boolean) {
    rangePop.hidden = !open
    $('.rp-btn', app).setAttribute('aria-expanded', String(open))
    if (open) replay(rangePop, 'popup-in')
  }

  function scroll(film: Film, t0: number, t1: number, sel: string | null, pad = 12) {
    film.span<{ from: number; to: number }>(
      t0,
      t1,
      (p, it) => {
        if (!it.c) {
          const el = sel ? $(sel, page) : null

          it.c = {
            from: page.scrollTop,
            to: el ? Math.min(el.offsetTop - pad, page.scrollHeight - page.clientHeight) : 0,
          }
        }

        page.scrollTop = lerp(it.c.from, it.c.to, p)
        $('.ph', app).classList.toggle('scrolled', page.scrollTop > 2)
      },
      E.io,
    )
  }

  return Object.assign(A, {
    setHeights,
    range,
    metric_,
    reset,
    relayout,
    grow,
    count,
    hover,
    track,
    pop,
    scroll,
    marker,
  })
}

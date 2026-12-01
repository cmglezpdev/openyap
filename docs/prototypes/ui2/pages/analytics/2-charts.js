// Charts. Each returns an element with an `update` method and keeps its nodes between updates.
const { h, icon, fmt, date } = UI2
const an = UI2.analytics

/* ---------- one tooltip for every mark ---------- */

let tip = null

// Unlike UI2.tooltip it opens at once and glides from mark to mark.
an.tip = {
  show(box, value, label, more) {
    if (!tip) {
      tip = h('div.an-tip', { role: 'presentation' })
      UI2.layerRoot().append(tip)
    }

    tip.replaceChildren(
      h('b', value),
      h('span', label),
      ...(more || []).map(([name, text]) =>
        h('div.an-tip-row', h('span', name), h('span.num', text)),
      ),
    )

    const root = UI2.layerRoot().getBoundingClientRect()
    const width = tip.offsetWidth
    const height = tip.offsetHeight
    const middle = box.left - root.left + box.width / 2
    const left = Math.max(8, Math.min(middle - width / 2, root.width - width - 8))
    let top = box.top - root.top - height - 8

    if (top < 8) top = box.bottom - root.top + 8

    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
  },
  hide() {
    tip?.remove()
    tip = null
  },
}

window.addEventListener('scroll', () => an.tip.hide(), true)

/* ---------- scales ---------- */

function niceStep(raw, integer) {
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].find((item) => item * power >= raw - 1e-12) * power

  return integer ? Math.max(1, Math.ceil(step)) : step
}

// Round tick values from 0. An audio axis is stepped in seconds when it is under a minute.
function ticksFor(max, metric) {
  if (!max) return { top: 1, ticks: [0] }

  const seconds = metric === 'minutes' && max < 1
  const scale = seconds ? 60 : 1

  const step = niceStep(
    (max * scale) / 3,
    an.metrics[metric].integer || seconds || metric === 'latency',
  )

  const ticks = []

  for (let value = 0; value < max * scale + step * 0.999; value += step) ticks.push(value / scale)

  return { top: ticks.at(-1), ticks }
}

/* ---------- timeline ---------- */

const unitName = { hour: 'hour', day: 'day', week: 'week', month: 'month' }

// barChart({ height, onPick(bucket) }).update({ buckets, metric })
an.barChart = function barChart({ height = 200, onPick, label = 'Timeline', tipRows } = {}) {
  const axis = h('div.an-y', { 'aria-hidden': 'true' })
  const grid = h('div.an-grid-lines', { 'aria-hidden': 'true' })
  const bars = h('div.an-bars')
  const ticks = h('div.an-x', { 'aria-hidden': 'true' })
  const live = h('span.sr-only', { 'aria-live': 'polite' })

  const plot = h(
    'div.an-plot',
    { tabindex: '0', role: 'group', 'aria-label': label },
    grid,
    bars,
    live,
  )

  const el = h('div.an-chart', { style: { '--chart-h': `${height}px` } }, axis, plot, ticks)
  let data = null
  let top = 1
  let active = -1

  const valueOf = (bucket) => bucket.totals[data.metric]

  function point(index, speak) {
    if (active >= 0) delete bars.children[active]?.dataset.on

    active = index

    if (index < 0) {
      delete plot.dataset.dim
      an.tip.hide()

      return
    }

    const bucket = data.buckets[index]
    const node = bars.children[index]
    const value = valueOf(bucket)
    const text = value === null ? 'Not recorded' : an.metrics[data.metric].text(value)

    plot.dataset.dim = ''
    node.dataset.on = ''

    an.tip.show(
      node.firstChild.getBoundingClientRect(),
      text,
      bucket.label,
      tipRows?.(bucket, data.metric),
    )

    if (speak) live.textContent = `${bucket.label}, ${text}`
  }

  const indexAt = (event) => {
    const box = bars.getBoundingClientRect()

    return Math.max(
      0,
      Math.min(
        data.buckets.length - 1,
        Math.floor(((event.clientX - box.left) / box.width) * data.buckets.length),
      ),
    )
  }

  plot.addEventListener('pointermove', (event) => {
    if (data?.buckets.length) {
      const index = indexAt(event)

      if (index !== active) point(index)
    }
  })

  plot.addEventListener('pointerleave', () => point(-1))
  plot.addEventListener('blur', () => point(-1))

  plot.addEventListener('click', (event) => {
    const bucket = data?.buckets[indexAt(event)]

    if (bucket && canPick()) {
      point(-1)
      onPick(bucket)
    }
  })

  plot.addEventListener('keydown', (event) => {
    const last = data.buckets.length - 1

    const next = {
      ArrowRight: () => Math.min(last, active + 1),
      ArrowLeft: () => (active < 0 ? last : Math.max(0, active - 1)),
      Home: () => 0,
      End: () => last,
    }[event.key]

    if (next) {
      event.preventDefault()
      point(next(), true)
    } else if (event.key === 'Enter' && active >= 0 && canPick()) onPick(data.buckets[active])
  })

  const canPick = () => onPick && data.unit !== 'hour' && data.buckets.length > 1

  function labels() {
    if (!data) return

    // The axis labels are out of flow, so the column gets its width from the longest one.
    axis.style.width = `${Math.max(...[...axis.children].map((node) => node.offsetWidth))}px`

    const count = data.buckets.length
    const width = bars.clientWidth || 600
    const slots = Math.max(2, Math.floor(width / 68))
    let show

    if (data.unit === 'hour') {
      const days = count / 24

      const every =
        [3, 6, 12, 24].find((hours) => (24 / hours) * days <= slots) || 24 * Math.ceil(days / slots)

      show = (bucket, index) => index % every === 0
    } else {
      const every = Math.ceil(count / slots)

      // Counted from the right, so the newest bar always has its label.
      show = (bucket, index) => (count - 1 - index) % every === 0
    }

    ticks.replaceChildren(
      ...data.buckets.flatMap((bucket, index) => {
        if (!show(bucket, index)) return []

        const at = ((index + 0.5) / count) * 100

        return h(
          'span',
          {
            style: { left: `${at}%` },
            'data-strong': bucket.hour === 0 && data.buckets.length > 24,
          },
          bucket.tick,
        )
      }),
    )

    // Keep the first and the last label inside the plot.
    const box = ticks.getBoundingClientRect()

    for (const node of ticks.children) {
      node.style.marginLeft = ''

      const own = node.getBoundingClientRect()

      if (own.right > box.right) node.style.marginLeft = `${box.right - own.right}px`
      else if (own.left < box.left) node.style.marginLeft = `${box.left - own.left}px`
    }
  }

  const observer = new ResizeObserver(() => (el.isConnected ? labels() : undefined))

  observer.observe(el)

  el.update = ({ buckets, metric, unit }) => {
    const same =
      data &&
      data.unit === unit &&
      data.buckets.length === buckets.length &&
      data.buckets[0]?.from === buckets[0]?.from

    data = { buckets, metric, unit }
    active = -1

    const max = Math.max(0, ...buckets.map((bucket) => valueOf(bucket) || 0))
    const scale = ticksFor(max, metric)

    top = scale.top

    plot.setAttribute(
      'aria-label',
      `${an.metrics[metric].label} by ${unitName[unit]}, ${buckets.length} bars. Use the arrow keys.`,
    )

    plot.dataset.pick = canPick() ? 'true' : 'false'
    delete plot.dataset.dim

    axis.replaceChildren(
      ...scale.ticks.map((value) =>
        h(
          'span',
          { style: { bottom: `${(value / top) * 100}%` } },
          an.metrics[metric].axis(value, scale.ticks[1] || 1),
        ),
      ),
    )

    grid.replaceChildren(
      ...scale.ticks.map((value) => h('i', { style: { bottom: `${(value / top) * 100}%` } })),
    )

    if (!same) {
      bars.style.setProperty('--n', buckets.length)

      bars.replaceChildren(
        ...buckets.map((bucket, index) =>
          h(
            'div.an-bar',
            { style: { '--d': `${Math.round((index / buckets.length) * 220)}ms` } },
            h('i'),
          ),
        ),
      )

      if (!UI2.reduced()) {
        for (const node of bars.children) node.firstChild.style.height = '0%'
        void bars.offsetHeight
      }
    }

    buckets.forEach((bucket, index) => {
      const value = valueOf(bucket)
      const mark = bars.children[index].firstChild

      mark.style.height = `${((value || 0) / top) * 100}%`
      if (value) delete mark.dataset.zero
      else mark.dataset.zero = ''
    })

    labels()
  }

  el.destroy = () => {
    observer.disconnect()
    an.tip.hide()
  }

  return el
}

/* ---------- sparkline ---------- */

// Drawn as bars when there are few points, so 3 days do not look like a mountain.
an.spark = function spark({ width = 88, height = 28 } = {}) {
  const el = h('span.an-spark', {
    'aria-hidden': 'true',
    style: { width: `${width}px`, height: `${height}px` },
  })

  el.update = (points) => {
    const max = Math.max(...points, 0)

    el.replaceChildren(
      ...points.map((value) =>
        h('i', {
          'data-zero': !value,
          style: { height: value ? `${Math.max(8, (value / max) * 100)}%` : undefined },
        }),
      ),
    )
  }

  return el
}

/* ---------- activity calendar: 53 weeks by 7 days, always painted ---------- */

const WEEKS = 53

// activity({ onPick(day) }).update({ rows, metric, range })
an.activity = function activity({ onPick } = {}) {
  const months = h('div.an-cal-months', { 'aria-hidden': 'true' })

  const weekdays = h(
    'div.an-cal-weekdays',
    { 'aria-hidden': 'true' },
    ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((name) => h('span', name)),
  )

  const cells = h('div.an-cal-cells', {
    role: 'grid',
    'aria-label': 'Activity of the last 12 months',
  })

  const el = h('div.an-cal', months, weekdays, cells)
  const today = date.today()
  const start = date.add(an.weekStart(today), -7 * (WEEKS - 1))
  const days = Array.from({ length: WEEKS * 7 }, (_, index) => date.add(start, index))
  let totals = new Map()
  let metric = 'words'
  let focus = today

  const nodes = days.map((day, index) =>
    h('div.an-cell', {
      role: 'gridcell',
      tabindex: '-1',
      'data-day': day,
      'data-future': day > today,
      'data-today': day === today,
      style: { '--c': Math.floor(index / 7) },
    }),
  )

  cells.append(...nodes)

  let shownMonth = ''
  let lastColumn = -9

  for (let week = 0; week < WEEKS; week += 1) {
    const day = days[week * 7]
    const month = day.slice(0, 7)

    if (month === shownMonth) continue

    shownMonth = month
    // A label needs 3 columns, and one at the edge would be cut.
    if (week - lastColumn < 3 || week > WEEKS - 2) continue
    // The first column often holds the end of a month.
    if (week === 0 && Number(day.slice(8)) > 14) continue

    lastColumn = week

    months.append(
      h(
        'span',
        { style: { gridColumn: week + 1 } },
        date.parse(day).toLocaleDateString('en-US', { month: 'short' }),
      ),
    )
  }

  const valueOf = (day) => totals.get(day)?.[metric] || 0

  const name = (day) =>
    date.parse(day).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })

  function show(node) {
    const day = node.dataset.day
    const sum = totals.get(day)

    if (!sum) return an.tip.show(node.getBoundingClientRect(), 'No dictations', name(day))

    const rest = ['words', 'dictations', 'minutes'].filter((key) => key !== metric)

    an.tip.show(
      node.getBoundingClientRect(),
      an.metrics[metric].text(sum[metric]),
      name(day),
      rest.map((key) => [an.metrics[key].label, an.metrics[key].short(sum[key])]),
    )
  }

  cells.addEventListener('pointerover', (event) => {
    const node = event.target.closest('.an-cell')

    if (node && !node.hasAttribute('data-future')) show(node)
    else an.tip.hide()
  })

  cells.addEventListener('pointerleave', () => an.tip.hide())

  cells.addEventListener('click', (event) => {
    const node = event.target.closest('.an-cell[data-level]:not([data-level="0"])')

    if (node) onPick?.(node.dataset.day)
  })

  cells.addEventListener('focusin', (event) => {
    if (event.target.matches(':focus-visible')) show(event.target)
  })

  cells.addEventListener('focusout', () => an.tip.hide())

  cells.addEventListener('keydown', (event) => {
    const moves = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }
    let next = null

    if (moves[event.key]) next = date.add(focus, moves[event.key])
    else if (event.key === 'Home') next = days[0]
    else if (event.key === 'End') next = today
    else if (event.key === 'Enter' && valueOf(focus)) onPick?.(focus)

    if (!next) return

    event.preventDefault()
    if (next < days[0] || next > today) return

    move(next)
    nodes[days.indexOf(focus)].focus({ preventScroll: true })
  })

  function move(day) {
    nodes[days.indexOf(focus)].tabIndex = -1
    focus = day
    nodes[days.indexOf(focus)].tabIndex = 0
  }

  move(today)

  el.update = ({ rows, metric: nextMetric, selected }) => {
    metric = nextMetric
    totals = new Map()

    for (const [day, list] of an.groupBy(
      rows.filter((row) => row.kind === 'transcription' && row.day >= start),
      (row) => row.day,
    ))
      totals.set(day, an.totals(list))

    const values = [...totals.values()]
      .map((sum) => sum[metric])
      .filter(Boolean)
      .sort((a, b) => a - b)

    const max = values.at(-1) || 1

    // Quartiles, so that one long day does not make a whole year pale. With few days, plain shares of the best.
    const limits =
      values.length > 8
        ? [0.25, 0.5, 0.75].map((q) => values[Math.floor(q * (values.length - 1))])
        : [0.25, 0.5, 0.75].map((q) => q * max)

    nodes.forEach((node, index) => {
      const value = valueOf(days[index])

      node.dataset.level = value ? String(1 + limits.filter((limit) => value > limit).length) : '0'

      node.setAttribute(
        'aria-label',
        `${name(days[index])}, ${value ? an.metrics[metric].text(value) : 'no dictations'}`,
      )

      if (selected === days[index]) node.dataset.selected = ''
      else delete node.dataset.selected
    })
  }

  el.summary = () => {
    const entries = [...totals]

    const best = entries.reduce(
      (top, entry) => (!top || entry[1][metric] > top[1][metric] ? entry : top),
      null,
    )

    return {
      active: entries.length,
      best: best && { day: best[0], value: best[1][metric] },
      total: entries.reduce((sum, [, item]) => sum + item[metric], 0),
    }
  }

  return el
}

an.legend = () =>
  h(
    'div.an-legend',
    'Less',
    h(
      'span',
      { 'aria-hidden': 'true' },
      [0, 1, 2, 3, 4].map((level) => h('i', { 'data-level': String(level) })),
    ),
    'More',
  )

an.calendarMetrics = ['words', 'dictations', 'minutes'].map((value) => ({
  value,
  label: { words: 'Words', dictations: 'Dictations', minutes: 'Minutes' }[value],
}))

/* ---------- ranked rows: models, apps, projects ---------- */

// A list whose rows travel to their new rank. draw(row) returns the cells of a row.
an.ranked = function ranked(name, { draw, onPick, label }) {
  const list = h('ul.an-ranked', { class: name, 'aria-label': label })

  list.update = (rows, max) => {
    UI2.flip(list, () => {
      const old = new Map([...list.children].map((node) => [node.dataset.key, node]))

      list.replaceChildren(
        ...rows.map((row) => {
          const node = old.get(row.id) || h('li', { 'data-key': row.id })
          const share = max ? (row.value || 0) / max : 0

          const button = h(
            onPick ? 'button.an-ranked-row' : 'div.an-ranked-row',
            {
              type: onPick ? 'button' : undefined,
              'aria-pressed': onPick ? String(Boolean(row.picked)) : undefined,
              onclick: onPick && (() => onPick(row)),
            },
            draw(row),
          )

          const meter = h('span.an-meter', { 'aria-hidden': 'true' }, h('i'))
          const before = node.querySelector('.an-meter > i')?.style.width || '0%'

          button.append(meter)
          node.replaceChildren(button)
          meter.firstChild.style.width = UI2.reduced() ? `${share * 100}%` : before
          void meter.offsetWidth
          requestAnimationFrame(() => (meter.firstChild.style.width = `${share * 100}%`))

          return node
        }),
      )
    })
  }

  return list
}

// As many places as fit beside the list of models, so both cards have one height.
an.placesBeside = (rows) => Math.max(3, Math.min(5, new Set(rows.map((row) => row.model)).size))

an.kindIcon = (kind) => (kind === 'transcription' ? 'audio-lines' : 'wand-sparkles')
an.kindName = (kind) => (kind === 'transcription' ? 'Transcription' : 'Cleanup')

// Models with logo, name, id, and numbers. The bar shows the chosen metric.
an.modelList = function modelList({ onPick, columns = ['requests', 'latency'] } = {}) {
  const head = h('div.an-ranked-head', { 'aria-hidden': 'true' })

  const list = an.ranked('an-models', {
    label: 'Models',
    onPick,
    draw: (row) => [
      UI2.logo(row.logo),
      h('span.an-models-name', h('b.truncate', row.name), h('small.truncate', row.id)),
      ...columns.map((key) =>
        h(
          'span.an-ranked-side.num',
          { 'data-col': key, 'data-main': key === row.metric },
          cell(row, key),
        ),
      ),
      columns.includes(row.metric)
        ? null
        : h('span.an-ranked-side.num', { 'data-main': '' }, cell(row, row.metric)),
    ],
  })

  // A cleanup model has no words or audio of its own.
  const cell = (row, key) =>
    (an.metrics[key].transcriptionOnly && row.kind === 'cleanup') || row.totals[key] === null
      ? '–'
      : an.metrics[key].short(row.totals[key])

  const el = h('div.an-models-wrap', head, list)

  el.update = ({ rows, metric, filter }) => {
    const speech = an.metrics[metric].transcriptionOnly
    const own = columns.includes(metric)

    el.style.setProperty('--cols', columns.length + (own ? 0 : 1))

    const shown = an
      .byModel(rows)
      .map((row) => ({
        ...row,
        metric,
        value: speech && row.kind === 'cleanup' ? null : row.totals[metric],
        picked: filter.models.includes(row.id),
      }))
      .sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || b.totals.requests - a.totals.requests)

    const name = (key) => (key === 'latency' ? 'Latency' : an.metrics[key].label)

    head.replaceChildren(
      h('span', 'Model'),
      ...columns.map((key) =>
        h('span.an-ranked-side', { 'data-col': key, 'data-main': key === metric }, name(key)),
      ),
      ...(own ? [] : [h('span.an-ranked-side', { 'data-main': '' }, name(metric))]),
    )

    list.update(shown, Math.max(0, ...shown.map((row) => row.value || 0)))
  }

  return el
}

an.placeList = function placeList({ limit = 4, onPick } = {}) {
  const name = h('span')

  const head = h(
    'div.an-ranked-head',
    { 'aria-hidden': 'true' },
    name,
    h('span.an-ranked-side', 'Dictations'),
    h('span.an-ranked-side', { 'data-main': '' }, 'Words'),
  )

  const list = an.ranked('an-places', {
    label: 'Where you dictate',
    onPick,
    draw: (row) => [
      h(
        'span.an-places-mark',
        { 'data-none': row.none, 'aria-hidden': 'true' },
        row.none ? icon('minus') : row.label[0].toUpperCase(),
      ),
      h('b.truncate', row.label),
      h('span.an-ranked-side.num', fmt.int(row.dictations)),
      h('span.an-ranked-side.num', { 'data-main': '' }, fmt.int(row.words)),
    ],
  })

  const more = UI2.button({
    label: 'Show all',
    variant: 'ghost',
    size: 'xs',
    onClick: () => ((open = !open), paint()),
  })

  const el = h('div.an-places-wrap', head, list, more)
  let open = false
  let rows = []

  function paint() {
    const shown = open ? rows : rows.slice(0, limit)

    list.update(
      shown.map((row) => ({ ...row, value: row.words })),
      rows.reduce((max, row) => Math.max(max, row.words), 0),
    )

    more.hidden = rows.length <= limit
    more.textContent = open ? 'Show less' : `Show all ${rows.length}`
  }

  el.update = (next, key = 'app', size = limit) => {
    rows = next
    limit = size
    name.textContent = key === 'app' ? 'App' : 'Project'
    paint()
  }

  return el
}

/* ---------- when you dictate ---------- */

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// Words by weekday and hour. 168 cells, all painted.
an.weekGrid = function weekGrid() {
  const cells = h('div.an-week-cells', { role: 'img' })
  const nodes = Array.from({ length: 168 }, () => h('i'))

  const names = h(
    'div.an-week-days',
    { 'aria-hidden': 'true' },
    weekdays.map((day) => h('span', day)),
  )

  const hours = h(
    'div.an-week-hours',
    { 'aria-hidden': 'true' },
    [0, 6, 12, 18].map((hour) => h('span', { style: { gridColumn: hour + 1 } }, an.hourName(hour))),
  )

  const el = h('div.an-week', names, cells, hours)
  let sums = []
  let counts = []

  cells.append(...nodes)

  cells.addEventListener('pointerover', (event) => {
    const index = nodes.indexOf(event.target)

    if (index < 0) return an.tip.hide()

    const hour = index % 24

    an.tip.show(
      event.target.getBoundingClientRect(),
      sums[index] ? an.plural(sums[index], 'word') : 'No dictations',
      `${weekdays[Math.floor(index / 24)]}, ${an.hourName(hour)} to ${an.hourName((hour + 1) % 24)}`,
      sums[index] ? [['Dictations', fmt.int(counts[index])]] : [],
    )
  })

  cells.addEventListener('pointerleave', () => an.tip.hide())

  el.update = (rows) => {
    sums = new Array(168).fill(0)
    counts = new Array(168).fill(0)

    for (const row of rows) {
      if (row.kind !== 'transcription') continue

      sums[row.weekday * 24 + row.hour] += row.words
      counts[row.weekday * 24 + row.hour] += 1
    }

    const max = Math.max(...sums)

    nodes.forEach((node, index) => {
      node.dataset.level = sums[index]
        ? String(Math.min(4, 1 + Math.floor((sums[index] / max) * 3.999)))
        : '0'
    })

    const best = max ? sums.indexOf(max) : -1

    cells.setAttribute(
      'aria-label',
      best < 0 ? 'No dictations' : `Words by weekday and hour. Busiest on ${el.peak()}.`,
    )
  }

  // The busiest cell, in words.
  el.peak = () => {
    const max = Math.max(...sums)

    if (!max) return null

    const index = sums.indexOf(max)

    const day = new Date(2024, 0, 1 + Math.floor(index / 24)).toLocaleDateString('en-US', {
      weekday: 'long',
    })

    return `${day}s, ${an.hourName(index % 24)} to ${an.hourName(((index % 24) + 1) % 24)}`
  }

  return el
}

/* ---------- small parts ---------- */

// The change from the previous period. Neutral on purpose: more words is not better, and more cost is not an error.
an.deltaBadge = function deltaBadge() {
  const el = h('span.an-delta', { tabindex: '-1' })
  let note = ''

  UI2.tooltip(el, () => note)

  el.update = (view, metric) => {
    const change = an.delta(view, metric)

    el.hidden = change === null
    if (change === null) return

    note = `${an.metrics[metric].short(view.previous[metric])} in ${date.range(view.before.from, view.before.to)}`

    el.replaceChildren(
      icon(change >= 0 ? 'arrow-up' : 'arrow-down'),
      change > 9.99 ? `${fmt.int(change + 1)}×` : fmt.percent(Math.abs(change)),
    )

    el.setAttribute(
      'aria-label',
      `${change >= 0 ? 'Up' : 'Down'} ${fmt.percent(Math.abs(change))}. ${note}`,
    )
  }

  return el
}

an.unitToggle = function unitToggle() {
  const el = h('div.an-unit')
  let drawn = ''

  el.update = (view) => {
    const key = view.units.join()

    if (key !== drawn) {
      drawn = key

      el.group = UI2.toggleGroup({
        size: 'xs',
        label: 'Group by',
        value: view.unit,
        items: view.units.map((unit) => ({
          value: unit,
          label: unit[0].toUpperCase() + unit.slice(1),
        })),
        onChange: (unit) => an.set({ unit }),
      })

      el.replaceChildren(el.group)
    } else el.group.set(view.unit)

    el.hidden = view.units.length < 2
  }

  return el
}

// Label, value and a quiet note. update(value, note)
an.stat = function stat(label, metric, { note: hint } = {}) {
  const value = h('dd.an-stat-value')
  const note = h('span.an-stat-note')

  const el = h(
    'div.an-stat',
    h(
      'dt',
      label,
      hint &&
        UI2.tooltip(
          h('span.an-hint', { tabindex: '0', role: 'img', 'aria-label': hint }, icon('info')),
          hint,
        ),
    ),
    value,
    note,
  )

  el.update = (amount, text = '') => {
    if (metric) an.figure(value, metric, amount)
    else value.replaceChildren(...(Array.isArray(amount) ? amount : [amount]))

    note.textContent = text
    note.hidden = !text
  }

  return el
}

an.days = (count) => [
  fmt.int(count),
  h('small', { 'data-role': 'unit' }, count === 1 ? 'day' : 'days'),
]

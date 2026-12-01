// Filter state, pure aggregation, and formatting. No DOM except for the small number nodes at the end.
const { h, fmt, date } = UI2

UI2.analytics = {}

const an = UI2.analytics

an.NONE = '__none'

/* ---------- formatting ---------- */

const fixed = (value, digits) =>
  value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

// $12.40, $0.0409, $0.0032, $0.00032. Four decimals below a dollar, two digits that matter below a cent.
an.money = function money(value) {
  if (value === null || value === undefined) return '–'
  if (value === 0) return '$0.00'
  if (value >= 1) return `$${fixed(value, 2)}`
  if (value >= 0.001) return `$${fixed(value, 4)}`

  const digits = Math.min(8, 1 - Math.floor(Math.log10(value)))

  return `$${fixed(value, digits)}`
}

an.moneyExact = (value) =>
  value === null ? 'Not recorded' : `$${fixed(value, 8).replace(/0{1,6}$/, '')}`

an.ms = (value) =>
  value === null || value === undefined
    ? '–'
    : value < 1000
      ? `${Math.round(value)} ms`
      : `${fixed(value / 1000, 2)} s`

an.minutes = function minutes(value) {
  if (value < 1) return `${Math.round(value * 60)} s`
  if (value < 60) return `${fixed(value, 1)} min`

  return `${Math.floor(value / 60)} h ${Math.round(value % 60)} min`
}

an.plural = (count, noun) => `${fmt.int(count)} ${noun}${count === 1 ? '' : 's'}`

const decimals = (value) => (value.toFixed(6).replace(/0+$/, '').split('.')[1] || '').length

/* ---------- metrics ---------- */

// parts: [[text, 'unit' | 'rest' | undefined]], drawn by an.figure.
const audioParts = (value) => {
  if (value < 1) return [[String(Math.round(value * 60))], ['s', 'unit']]
  if (value < 60) return [[fixed(value, 1)], ['min', 'unit']]

  return [
    [String(Math.floor(value / 60))],
    ['h', 'unit'],
    [String(Math.round(value % 60)).padStart(2, '0')],
    ['min', 'unit'],
  ]
}

const moneyParts = (value) => {
  const text = an.money(value)

  // The digits after the cents step back, so the amount reads as 16 cents and not as a serial number.
  return value >= 0.01 && value < 1 ? [[text.slice(0, 5)], [text.slice(5), 'rest']] : [[text]]
}

an.metrics = {
  words: {
    label: 'Words',
    icon: 'text',
    text: (value) => an.plural(Math.round(value), 'word'),
    short: (value) => fmt.int(value),
    axis: (value) => fmt.compact(value),
    parts: (value) => [[fmt.int(value)]],
    integer: true,
    transcriptionOnly: true,
  },
  minutes: {
    label: 'Audio',
    icon: 'audio-lines',
    text: an.minutes,
    short: an.minutes,
    axis: (value) =>
      value === 0 ? '0' : value < 1 ? `${Math.round(value * 60)}s` : `${Number(value.toFixed(1))}m`,
    parts: audioParts,
    transcriptionOnly: true,
  },
  requests: {
    label: 'Requests',
    icon: 'arrow-up-down',
    text: (value) => an.plural(value, 'request'),
    short: (value) => fmt.int(value),
    axis: (value) => fmt.compact(value),
    parts: (value) => [[fmt.int(value)]],
    integer: true,
  },
  cost: {
    label: 'Cost',
    icon: 'circle-dollar-sign',
    text: an.money,
    short: an.money,
    // All ticks get the decimals of the finest one.
    axis: (value, step) =>
      value === 0 ? '$0' : `$${value.toFixed(step >= 1 ? 0 : Math.max(2, decimals(step)))}`,
    parts: moneyParts,
  },
  dictations: {
    label: 'Dictations',
    icon: 'mic',
    text: (value) => an.plural(value, 'dictation'),
    short: (value) => fmt.int(value),
    axis: (value) => fmt.compact(value),
    parts: (value) => [[fmt.int(value)]],
    integer: true,
  },
  latency: {
    label: 'Median latency',
    icon: 'timer',
    text: an.ms,
    short: an.ms,
    axis: (value) =>
      value < 1000 ? `${Math.round(value)} ms` : `${Number((value / 1000).toFixed(1))} s`,
    parts: (value) =>
      value < 1000
        ? [[String(Math.round(value))], ['ms', 'unit']]
        : [[fixed(value / 1000, 2)], ['s', 'unit']],
  },
  wpm: {
    label: 'Words per minute',
    icon: 'gauge',
    text: (value) => `${Math.round(value)} words per minute`,
    parts: (value) => [[String(Math.round(value))]],
  },
}

/* ---------- models ---------- */

const guesses = [
  [/whisper|gpt/i, 'openai'],
  [/llama/i, 'meta'],
  [/gemini/i, 'google'],
  [/claude/i, 'anthropic'],
  [/mistral|voxtral/i, 'mistral'],
]

const names = { 'whisper-large-v3-turbo': 'Whisper Large v3 Turbo' }

an.modelInfo = function modelInfo(id) {
  const model = UI2.model(id)

  if (model) return { id, name: model.name, logo: model.logo }

  return {
    id,
    name: names[id] || id,
    logo: guesses.find(([test]) => test.test(id))?.[1] || 'generic',
  }
}

/* ---------- rows ---------- */

const prepared = new WeakMap()

// Adds the local day, hour and weekday once, so filters and charts never parse a date again.
function prepare(rows) {
  if (!prepared.has(rows))
    prepared.set(
      rows,
      rows.map((row) => {
        const at = new Date(row.createdAt)

        return {
          ...row,
          at: at.getTime(),
          day: date.iso(at),
          hour: at.getHours(),
          weekday: (at.getDay() + 6) % 7,
          app: row.target ? row.target.appName : an.NONE,
          project: row.target?.project || an.NONE,
        }
      }),
    )

  return prepared.get(rows)
}

const nothing = []

an.datasets = {
  year: { label: 'Full year', rows: () => prepare(UI2.data.requests) },
  mine: { label: 'My 64 requests', rows: () => prepare(UI2.data.emptyish) },
  empty: { label: 'Empty', rows: () => nothing },
}

/* ---------- state ---------- */

const noFilter = () => ({
  kind: 'all',
  cost: 'all',
  models: [],
  apps: [],
  projects: [],
  num: {},
})

an.presets = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'month', label: 'This month' },
  { value: 'all', label: 'All time' },
]

const wantedData = new URLSearchParams(location.hash.slice(1)).get('data')

let state = {
  data: an.datasets[wantedData] ? wantedData : 'mine',
  range: { preset: '30d' },
  // The range to go back to after a click on a day or a bar.
  before: null,
  filter: noFilter(),
  metric: 'words',
  usage: 'cost',
  unit: 'auto',
}

const listeners = new Set()

an.state = () => state

an.set = function set(patch) {
  state = { ...state, ...patch }
  for (const listener of [...listeners]) listener(state)
}

an.on = function on(listener) {
  listeners.add(listener)

  return () => listeners.delete(listener)
}

an.setFilter = (patch) => an.set({ filter: { ...state.filter, ...patch } })
an.resetFilter = () => an.set({ filter: noFilter() })
an.setRange = (range) => an.set({ range, before: null, unit: 'auto' })

// A click on a day or on a bar narrows the range. Remove its chip to go back.
an.zoom = function zoom(from, to) {
  const max = date.today()
  const end = to > max ? max : to

  an.set({
    range: { preset: 'custom', from, to: end },
    before: state.before || state.range,
    unit: 'auto',
  })
}

an.unzoom = () => an.set({ range: state.before, before: null, unit: 'auto' })

an.setData = (data) =>
  an.set({ data, filter: noFilter(), before: null, range: { preset: '30d' }, unit: 'auto' })

an.toggleIn = function toggleIn(key, value) {
  const list = state.filter[key]

  an.setFilter({
    [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value],
  })
}

/* ---------- filter ---------- */

an.numbers = {
  cost: { label: 'Cost', get: (row) => row.costUsd, format: (v) => (v === 0 ? '$0' : an.money(v)) },
  audio: {
    label: 'Audio length',
    get: (row) => row.audioSeconds,
    format: (v) => `${Math.round(v)} s`,
  },
  latency: { label: 'Latency', get: (row) => row.elapsedMs, format: (v) => an.ms(v) },
  words: { label: 'Words', get: (row) => row.words, format: (v) => fmt.int(v) },
}

function matches(row, filter) {
  if (filter.kind !== 'all' && row.kind !== filter.kind) return false
  if (filter.cost !== 'all' && (filter.cost === 'known') !== (row.costUsd !== null)) return false
  if (filter.models.length && !filter.models.includes(row.model)) return false
  if (filter.apps.length && !filter.apps.includes(row.app)) return false
  if (filter.projects.length && !filter.projects.includes(row.project)) return false

  for (const [key, [low, high]] of Object.entries(filter.num)) {
    const value = an.numbers[key].get(row)

    // A request without the value never matches a range, as in the app today.
    if (value === null || value < low || value > high) return false
  }

  return true
}

an.resolveRange = function resolveRange(range, first) {
  const to = date.today()

  if (range.preset === 'custom') return { from: range.from, to: range.to }
  if (range.preset === 'all') return { from: first && first < to ? first : to, to }
  if (range.preset === 'month') return { from: date.monthStart(to), to }

  return { from: date.add(to, 1 - Number.parseInt(range.preset, 10)), to }
}

an.rangeLabel = (range) =>
  range.preset === 'custom'
    ? date.range(range.from, range.to)
    : an.presets.find((item) => item.value === range.preset).label

an.dayCount = (from, to) => Math.round((date.parse(to) - date.parse(from)) / 864e5) + 1

/* ---------- aggregation ---------- */

an.median = function median(values) {
  if (!values.length) return null

  const list = [...values].sort((a, b) => a - b)
  const middle = Math.floor(list.length / 2)

  return list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2
}

an.totals = function totals(rows) {
  let cost = 0
  let costKnown = 0
  let words = 0
  let seconds = 0
  let transcriptions = 0
  let spokenWords = 0
  let spokenSeconds = 0
  const elapsed = []
  const sessions = new Set()

  for (const row of rows) {
    if (row.costUsd !== null) {
      cost += row.costUsd
      costKnown += 1
    }
    if (row.elapsedMs !== null) elapsed.push(row.elapsedMs)
    if (row.kind !== 'transcription') continue

    transcriptions += 1
    words += row.words
    seconds += row.audioSeconds || 0
    sessions.add(row.sessionId || row.id)

    if (row.words > 0 && row.audioSeconds > 0) {
      spokenWords += row.words
      spokenSeconds += row.audioSeconds
    }
  }

  return {
    requests: rows.length,
    cost: costKnown || !rows.length ? cost : null,
    costKnown,
    words: transcriptions || !rows.length ? words : null,
    minutes: transcriptions || !rows.length ? seconds / 60 : null,
    transcriptions,
    dictations: sessions.size,
    wpm: spokenSeconds ? spokenWords / (spokenSeconds / 60) : null,
    latency: an.median(elapsed),
    slow: elapsed.length
      ? elapsed.sort((a, b) => a - b)[
          Math.min(elapsed.length - 1, Math.floor(elapsed.length * 0.95))
        ]
      : null,
  }
}

an.groupBy = function groupBy(rows, key) {
  const groups = new Map()

  for (const row of rows) {
    const id = key(row)

    if (groups.has(id)) groups.get(id).push(row)
    else groups.set(id, [row])
  }

  return groups
}

an.weekStart = (iso) => date.add(iso, -((date.parse(iso).getDay() + 6) % 7))

const unitNames = { hour: 'hour', day: 'day', week: 'week', month: 'month' }

an.unitsFor = function unitsFor(days) {
  return Object.keys(unitNames).filter(
    (unit) =>
      ({ hour: days <= 7, day: days >= 2 && days <= 186, week: days >= 15, month: days >= 60 })[
        unit
      ],
  )
}

an.autoUnit = (days) => (days <= 3 ? 'hour' : days <= 92 ? 'day' : days <= 400 ? 'week' : 'month')

const hourName = (hour) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`

an.hourName = hourName

an.buckets = function buckets(rows, from, to, unit) {
  const list = []

  if (unit === 'hour') {
    const groups = an.groupBy(rows, (row) => `${row.day} ${row.hour}`)
    const now = new Date(Date.UTC(2026, 11, 1, 17, 30))

    for (let day = from; day <= to; day = date.add(day, 1))
      for (let hour = 0; hour < 24; hour += 1) {
        if (day === date.today() && hour > now.getHours()) break

        list.push({
          from: day,
          to: day,
          hour,
          label: `${fmt.date(day)}, ${hourName(hour)} to ${hourName((hour + 1) % 24)}`,
          tick: hour === 0 ? fmt.date(day) : hourName(hour),
          rows: groups.get(`${day} ${hour}`) || nothing,
        })
      }
  } else {
    const start = { day: (d) => d, week: an.weekStart, month: date.monthStart }[unit]

    const next = {
      day: (d) => date.add(d, 1),
      week: (d) => date.add(d, 7),
      month: (d) => date.addMonths(d, 1),
    }[unit]

    const groups = an.groupBy(rows, (row) => start(row.day))

    for (let day = start(from); day <= to; day = next(day)) {
      const end = date.add(next(day), -1)

      list.push({
        from: day,
        to: end,
        label:
          unit === 'day'
            ? date.parse(day).toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : unit === 'month'
              ? date.parse(day).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
              : date.range(day, end),
        tick:
          unit === 'month'
            ? date.parse(day).toLocaleDateString('en-US', { month: 'short' })
            : fmt.date(day),
        rows: groups.get(day) || nothing,
      })
    }
  }

  for (const bucket of list) bucket.totals = an.totals(bucket.rows)

  return list
}

// Merges neighbours until at most `size` points are left, for a sparkline.
an.sparkPoints = function sparkPoints(buckets, metric, size = 24) {
  const step = Math.max(1, Math.ceil(buckets.length / size))
  const points = []

  for (let i = 0; i < buckets.length; i += step) {
    const part = buckets.slice(i, i + step)

    // A median does not add up, so it is taken again over the merged rows.
    points.push(
      metric === 'latency'
        ? an.totals(part.flatMap((bucket) => bucket.rows)).latency || 0
        : part.reduce((sum, bucket) => sum + (bucket.totals[metric] || 0), 0),
    )
  }

  return points
}

// Runs of local days with a transcription, over all history. The current run must end today.
an.streaks = function streaks(rows) {
  const days = [
    ...new Set(rows.filter((row) => row.kind === 'transcription').map((row) => row.day)),
  ].sort()

  let longest = 0
  let run = 0
  let last = null

  for (const day of days) {
    run = last && date.add(last, 1) === day ? run + 1 : 1
    longest = Math.max(longest, run)
    last = day
  }

  return { current: last === date.today() ? run : 0, longest, active: days.length }
}

an.byModel = (rows) =>
  [...an.groupBy(rows, (row) => row.model)].map(([id, list]) => ({
    id,
    ...an.modelInfo(id),
    kind: list[0].kind,
    totals: an.totals(list),
  }))

// Per session, from its latest transcription. A row without a session counts alone.
an.byPlace = function byPlace(rows, key) {
  const sessions = new Map()

  for (const row of rows) {
    if (row.kind !== 'transcription') continue

    const id = row.sessionId || row.id
    const seen = sessions.get(id)

    if (!seen || seen.at < row.at) sessions.set(id, row)
  }

  return [...an.groupBy([...sessions.values()], (row) => row[key])]
    .map(([id, list]) => ({
      id,
      label: an.placeName(key, id),
      none: id === an.NONE,
      words: list.reduce((sum, row) => sum + row.words, 0),
      dictations: list.length,
    }))
    .sort((a, b) => a.none - b.none || b.words - a.words)
}

an.placeName = (key, id) => (id === an.NONE ? (key === 'app' ? 'Not pasted' : 'No project') : id)

let cache = null

// Everything a variant draws, for the state of now.
an.view = function view() {
  if (cache?.state === state) return cache

  const all = an.datasets[state.data].rows()
  const first = all.length ? all.at(-1).day : null
  const range = an.resolveRange(state.range, first)
  const inRange = all.filter((row) => row.day >= range.from && row.day <= range.to)
  const anyDay = all.filter((row) => matches(row, state.filter))
  const rows = anyDay.filter((row) => row.day >= range.from && row.day <= range.to)

  // A new user has 3 days inside "Last 30 days". The chart starts at the first request.
  const start = first && first > range.from && first <= range.to ? first : range.from
  const days = an.dayCount(start, range.to)
  const units = an.unitsFor(days)
  const unit = units.includes(state.unit) ? state.unit : an.autoUnit(days)
  const length = an.dayCount(range.from, range.to)
  const before = { from: date.add(range.from, -length), to: date.add(range.from, -1) }
  // A previous period that starts before the first request would compare with nothing.
  const comparable = first && first <= before.from && state.range.preset !== 'all'

  const bare = an.filterCount(state.filter) === 0

  cache = {
    state,
    all,
    first,
    range,
    start,
    trimmed: start !== range.from,
    days,
    units,
    unit,
    rows,
    anyDay,
    inRange,
    totals: an.totals(rows),
    before,
    previous: comparable
      ? an.totals(anyDay.filter((row) => row.day >= before.from && row.day <= before.to))
      : null,
    buckets: an.buckets(rows, start, range.to, unit),
    streaks: an.streaks(all),
  }

  // The same view without the filters, for a tab that only follows the date range.
  cache.plain = bare
    ? cache
    : {
        ...cache,
        rows: inRange,
        anyDay: all,
        totals: an.totals(inRange),
        previous: comparable
          ? an.totals(all.filter((row) => row.day >= before.from && row.day <= before.to))
          : null,
        buckets: an.buckets(inRange, start, range.to, unit),
      }

  return cache
}

// Change from the previous period as a ratio, or null when there is nothing to compare with.
an.delta = (view, metric) => {
  const now = view.totals[metric]
  const then = view.previous?.[metric]

  return then && now !== null ? now / then - 1 : null
}

an.filterCount = function filterCount(filter) {
  return (
    (filter.kind !== 'all') +
    (filter.cost !== 'all') +
    filter.models.length +
    filter.apps.length +
    filter.projects.length +
    Object.keys(filter.num).length
  )
}

an.activeDays = (rows) =>
  new Set(rows.filter((row) => row.kind === 'transcription').map((row) => row.day)).size

/* ---------- figures ---------- */

// Writes a number with a quiet unit, and counts from the number on screen.
const shown = new WeakMap()

an.figure = function figure(node, metric, value) {
  const paint = (amount) =>
    node.replaceChildren(
      ...an.metrics[metric]
        .parts(amount)
        .map(([text, role]) => (role ? h('small', { 'data-role': role }, text) : text)),
    )

  const old = shown.get(node)

  if (old) cancelAnimationFrame(old.frame)
  if (value === null || value === undefined) {
    shown.delete(node)
    node.replaceChildren('–')

    return
  }

  const from = old && old.metric === metric ? old.value : 0
  const entry = { metric, value, frame: 0 }

  shown.set(node, entry)
  if (UI2.reduced() || from === value) return paint(value)

  const begin = performance.now()

  const step = (time) => {
    const t = Math.min(1, Math.max(0, (time - begin) / 600))
    const eased = 1 - (1 - t) ** 4
    const amount = from + (value - from) * eased

    paint(t === 1 ? value : an.metrics[metric].integer ? Math.round(amount) : amount)
    if (t < 1) entry.frame = requestAnimationFrame(step)
  }

  step(begin)
}

// A: one scroll, from simple to detailed. The four numbers are the switch of the chart below them.
const { h, icon, fmt, date } = UI2
const an = UI2.analytics

an.onData = function onData(el, ctx, draw) {
  const update = () => draw(an.view())
  const stop = an.on(update)
  const undo = an.dataSwitch()

  update()

  return () => {
    stop()
    undo()
    an.tip.hide()
  }
}

// A card with a title on the left and controls on the right.
an.panel = (title, { action, description, class: name, body }) =>
  h(
    'section.card.an-panel',
    { class: name, 'data-size': 'sm' },
    h(
      'div.card-header',
      h('div.an-panel-title', h('h3.card-title', title), description),
      action && h('div.card-action', action),
    ),
    body,
  )

// Where the activity data comes from, in words.
an.startNote = (view) => (view.trimmed ? `First request ${fmt.date(view.first)}` : '')

// What to say when there is no earlier period to compare with.
an.rangeNote = (view) =>
  view.trimmed
    ? `Since your first request on ${fmt.date(view.first)}`
    : date.range(view.range.from, view.range.to)

an.emptyPage = () =>
  UI2.empty({
    icon: 'mic',
    title: 'Nothing recorded yet',
    description: h(
      'span.an-empty-text',
      'Press ',
      UI2.kbd('⌥', 'D'),
      ' in any app and talk. Words, time and cost show here after the first dictation.',
    ),
  })

an.noMatch = (rangeOnly) => {
  const { filter, before } = an.state()
  const filtered = !rangeOnly && an.filterCount(filter) > 0

  return UI2.empty({
    icon: 'search-x',
    title: filtered ? 'No request matches these filters' : 'No requests in this range',
    description: filtered
      ? 'Remove a filter, or look at a longer range.'
      : `Nothing between ${date.range(an.view().range.from, an.view().range.to)}.`,
    actions: h(
      'div.an-empty-actions',
      filtered &&
        UI2.button({ label: 'Reset filters', variant: 'outline', onClick: an.resetFilter }),
      before
        ? UI2.button({ label: 'Back to the last range', variant: 'outline', onClick: an.unzoom })
        : an.state().range.preset !== 'all' &&
            UI2.button({
              label: 'Show all time',
              variant: 'outline',
              onClick: () => an.setRange({ preset: 'all' }),
            }),
    ),
  })
}

// The four numbers on top. Each one picks the metric of the chart.
// source is the state key that holds the choice.
an.metricStrip = function metricStrip(keys, source = 'metric') {
  const cells = keys.map((key) => {
    const value = h('span.an-strip-value')
    const delta = an.deltaBadge()
    const note = h('span.an-strip-note.truncate')
    const spark = an.spark()

    const el = h(
      'button.an-strip-cell',
      {
        type: 'button',
        role: 'radio',
        'data-metric': key,
        onclick: () => an.set({ [source]: key }),
      },
      h('span.an-strip-label', icon(an.metrics[key].icon), an.metrics[key].label, delta),
      h('span.an-strip-main', value, spark),
      note,
    )

    return { key, el, value, delta, note, spark }
  })

  const el = h(
    'div.an-strip',
    { role: 'radiogroup', 'aria-label': 'Metric of the chart', style: { '--cells': keys.length } },
    cells.map((cell) => cell.el),
  )

  const glide = UI2.glide(el, () => cells.find((cell) => cell.key === an.state()[source])?.el)

  el.addEventListener('keydown', (event) => {
    const index = cells.findIndex((cell) => cell.el === document.activeElement)
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]

    if (!step || index < 0) return

    event.preventDefault()

    const next = cells[(index + step + cells.length) % cells.length]

    next.el.focus()
    next.el.click()
  })

  el.update = (view) => {
    const { totals } = view

    const notes = {
      words:
        totals.words === null ? 'Transcriptions only' : an.plural(totals.dictations, 'dictation'),
      minutes:
        totals.minutes === null
          ? 'Transcriptions only'
          : totals.dictations
            ? `${fmt.clock((totals.minutes * 60) / totals.dictations)} per dictation`
            : 'No audio',
      requests: `${fmt.int(totals.transcriptions)} speech, ${fmt.int(totals.requests - totals.transcriptions)} cleanup`,
      cost:
        totals.costKnown < totals.requests
          ? `${fmt.int(totals.costKnown)} of ${fmt.int(totals.requests)} recorded`
          : totals.dictations
            ? `${an.money((totals.cost || 0) / totals.dictations)} per dictation`
            : 'Nothing spent',
      latency: totals.slow === null ? 'Not recorded' : `95% under ${an.ms(totals.slow)}`,
    }

    for (const cell of cells) {
      const on = cell.key === view.state[source]

      cell.el.setAttribute('aria-checked', String(on))
      cell.el.tabIndex = on ? 0 : -1
      an.figure(cell.value, cell.key, totals[cell.key])
      cell.value.title = cell.key === 'cost' ? an.moneyExact(totals.cost) : ''
      cell.delta.update(view, cell.key)
      cell.note.textContent = notes[cell.key]
      cell.spark.update(an.sparkPoints(view.buckets, cell.key))
    }

    glide()
  }

  return el
}

an.bucketRows = (bucket, metric) =>
  ['words', 'minutes', 'requests', 'cost']
    .filter((key) => key !== metric && bucket.totals[key])
    .map((key) => [an.metrics[key].label, an.metrics[key].short(bucket.totals[key])])

// The calendar with its numbers: shared by A and B.
an.activityPanel = function activityPanel(
  keys = ['current', 'longest', 'active', 'best', 'wpm', 'latency'],
) {
  let metric = 'words'
  const calendar = an.activity({ onPick: (day) => an.zoom(day, day) })
  const total = h('span.an-panel-note')

  const toggle = UI2.toggleGroup({
    label: 'Calendar metric',
    size: 'xs',
    value: metric,
    items: an.calendarMetrics,
    onChange: (value) => {
      metric = value
      draw(an.view())
    },
  })

  const items = {
    current: an.stat('Current streak', null),
    longest: an.stat('Longest streak', null),
    active: an.stat('Active days', null),
    best: an.stat('Best day', null),
    wpm: an.stat('Words per minute', 'wpm'),
    latency: an.stat('Median latency', 'latency'),
  }

  const rail = h(
    'dl.an-rail',
    { style: { '--stats': keys.length }, 'data-count': String(keys.length) },
    keys.map((key) => items[key]),
  )

  const el = an.panel('Activity', {
    class: 'an-activity',
    description: total,
    action: toggle,
    body: h(
      'div.card-content.an-activity-body',
      calendar,
      h('div.an-activity-foot', an.legend()),
      rail,
    ),
  })

  function draw(view) {
    const single =
      view.range.from === view.range.to && view.state.range.preset === 'custom'
        ? view.range.from
        : null

    calendar.update({ rows: view.anyDay, metric, selected: single })

    const summary = calendar.summary()

    total.textContent = summary.total
      ? `${an.metrics[metric].text(summary.total)} in the last 12 months`
      : 'No dictations in the last 12 months'

    const scope =
      view.state.range.preset === 'custom'
        ? 'in this range'
        : an.rangeLabel(view.state.range).toLowerCase()

    items.current.update(
      an.days(view.streaks.current),
      view.streaks.current ? 'up to today' : 'nothing today',
    )

    items.longest.update(an.days(view.streaks.longest), 'all time')
    items.active.update(an.days(summary.active), 'last 12 months')

    items.best.update(
      summary.best ? fmt.date(summary.best.day) : '–',
      summary.best ? an.metrics[metric].text(summary.best.value) : 'no dictations',
    )

    items.wpm.update(view.totals.wpm, scope)
    items.latency.update(view.totals.latency, scope)
  }

  el.update = draw

  return el
}

an.placesPanel = function placesPanel({ limit, pick = true } = {}) {
  let key = 'app'

  const list = an.placeList({
    limit,
    onPick: pick && ((row) => an.toggleIn(key === 'app' ? 'apps' : 'projects', row.id)),
  })

  const toggle = UI2.toggleGroup({
    label: 'Group',
    size: 'xs',
    value: key,
    items: [
      { value: 'app', label: 'Apps' },
      { value: 'project', label: 'Projects' },
    ],
    onChange: (value) => {
      key = value
      draw(an.view())

      void UI2.animate(
        list,
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 260 },
      )
    },
  })

  const el = an.panel('Where you dictate', {
    class: 'an-places-panel',
    action: toggle,
    body: h('div.card-content', list),
  })

  function draw(view) {
    const chosen = pick ? view.state.filter[key === 'app' ? 'apps' : 'projects'] : []

    list.update(
      an.byPlace(view.rows, key).map((row) => ({ ...row, picked: chosen.includes(row.id) })),
      key,
      limit || an.placesBeside(view.rows),
    )
  }

  el.update = draw

  return el
}

an.variantA = function variantA(el, ctx) {
  const range = an.rangeButton()
  const filters = an.filterButton()

  ctx.setActions(range, filters)

  const chips = an.chipRow()
  const strip = an.metricStrip(['words', 'minutes', 'requests', 'cost'])
  const unit = an.unitToggle()
  const title = h('h3.card-title')
  const note = h('span.an-panel-note')

  const chart = an.barChart({
    height: 180,
    tipRows: an.bucketRows,
    onPick: (bucket) => an.zoom(bucket.from, bucket.to),
  })

  const chartHost = h('div.an-timeline-host')

  const overview = h(
    'section.card.an-overview',
    { 'aria-label': 'Overview' },
    strip,
    h(
      'div.an-timeline',
      h('div.an-timeline-head', h('div.an-panel-title', title, note), unit),
      chartHost,
    ),
  )

  const activity = an.activityPanel()

  const models = an.modelList({
    onPick: (row) => an.toggleIn('models', row.id),
    columns: ['requests', 'latency'],
  })

  const modelsPanel = an.panel('Models', {
    class: 'an-models-panel',
    body: h('div.card-content', models),
  })

  const places = an.placesPanel()
  const table = an.requestsTable({ detail: 'inline' })
  const pair = h('div.an-cols', modelsPanel, places)
  const body = h('div.an-stack', overview, activity, pair, table)

  el.append(h('div.an.an-a', chips, body))
  chartHost.append(chart)

  let mode = ''

  const stop = an.onData(el, ctx, (view) => {
    const { metric } = view.state
    const next = !view.all.length ? 'empty' : !view.rows.length ? 'none' : 'data'

    range.update()
    filters.update()
    chips.update(view)
    strip.update(view)
    activity.update(view)
    title.textContent = `${an.metrics[metric].label} by ${view.unit}`
    note.textContent = an.startNote(view)
    unit.update(view)

    if (next !== mode) {
      mode = next
      pair.hidden = table.hidden = next !== 'data'
      unit.hidden = next !== 'data'
      overview.dataset.mode = next

      chartHost.replaceChildren(
        next === 'data' ? chart : next === 'empty' ? an.emptyPage() : an.noMatch(),
      )
    } else if (next === 'none') chartHost.replaceChildren(an.noMatch())

    if (next !== 'data') return

    chart.update({ buckets: view.buckets, metric, unit: view.unit })
    models.update({ rows: view.rows, metric, filter: view.state.filter })
    places.update(view)
    table.update(view)
  })

  return () => {
    stop()
    chart.destroy()
  }
}

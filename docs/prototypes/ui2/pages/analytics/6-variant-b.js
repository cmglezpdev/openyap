// B: two tabs. Overview is about your dictation, Usage is about requests, models and money.
const { h, icon, fmt, date } = UI2
const an = UI2.analytics

function overviewTab() {
  const hero = h('div.an-hero')
  const heroNote = h('p.an-hero-note')
  const delta = an.deltaBadge()
  const unit = an.unitToggle()
  const note = h('span.an-panel-note')

  const chart = an.barChart({
    height: 168,
    onPick: (bucket) => an.zoom(bucket.from, bucket.to),
    tipRows: (bucket) => an.bucketRows(bucket, 'words').filter(([name]) => name === 'Audio'),
  })

  const host = h('div.an-b-chart', chart)

  const facts = {
    minutes: an.stat('Time talking', 'minutes'),
    dictations: an.stat('Dictations', 'dictations'),
    wpm: an.stat('Words per minute', 'wpm'),
  }

  const top = h(
    'section.card.an-b-top',
    { 'aria-label': 'Words' },
    h(
      'div.an-b-left',
      h('span.an-b-label', 'Words', delta),
      hero,
      heroNote,
      h('dl.an-b-facts', Object.values(facts)),
    ),
    h('div.an-b-right', h('div.an-timeline-head', note, unit), host),
  )

  const activity = an.activityPanel(['current', 'longest', 'active', 'best'])
  const week = an.weekGrid()
  const peak = h('span.an-panel-note')

  const when = an.panel('When you dictate', {
    description: peak,
    class: 'an-when',
    body: h('div.card-content', week),
  })

  const places = an.placesPanel({ pick: false, limit: 4 })
  const pair = h('div.an-cols.an-cols-even', when, places)
  const el = h('div.an-stack', top, activity, pair)
  let mode = ''

  el.update = (view) => {
    // This tab has no filters of its own, so it reads the range only.
    const { plain } = view
    const next = !view.all.length ? 'empty' : !plain.totals.dictations ? 'none' : 'data'

    if (next !== mode) {
      mode = next
      top.dataset.mode = next
      pair.hidden = next !== 'data'

      top.replaceChildren(
        ...(next === 'data' ? top.parts : [next === 'empty' ? an.emptyPage() : an.noMatch(true)]),
      )
    } else if (next === 'none') top.replaceChildren(an.noMatch(true))

    activity.update(plain)
    if (next !== 'data') return

    an.figure(hero, 'words', plain.totals.words)
    delta.update(plain, 'words')

    heroNote.textContent = plain.previous
      ? `${fmt.int(plain.previous.words || 0)} in the ${an.plural(an.dayCount(view.before.from, view.before.to), 'day')} before`
      : an.rangeNote(view)

    facts.minutes.update(plain.totals.minutes)
    facts.dictations.update(plain.totals.dictations)
    facts.wpm.update(plain.totals.wpm)
    note.textContent = `Words by ${view.unit}`
    unit.update(view)
    chart.update({ buckets: plain.buckets, metric: 'words', unit: view.unit })
    week.update(plain.rows)

    const best = week.peak()

    peak.textContent = best ? `Busiest on ${best}` : ''
    places.update(plain)
  }

  top.parts = [...top.children]
  el.destroy = chart.destroy

  return el
}

function usageTab() {
  const filters = an.filterButton({ align: 'start' })
  const chips = an.chipRow({ lead: filters })
  const strip = an.metricStrip(['cost', 'requests', 'latency'], 'usage')
  const unit = an.unitToggle()
  const title = h('h3.card-title')
  const note = h('span.an-panel-note')

  const chart = an.barChart({
    height: 168,
    tipRows: (bucket, metric) =>
      ['cost', 'requests', 'latency']
        .filter((key) => key !== metric && bucket.totals[key])
        .map((key) => [an.metrics[key].label, an.metrics[key].short(bucket.totals[key])]),
    onPick: (bucket) => an.zoom(bucket.from, bucket.to),
  })

  const host = h('div.an-timeline-host', chart)

  const overview = h(
    'section.card.an-overview',
    { 'aria-label': 'Usage' },
    strip,
    h(
      'div.an-timeline',
      h('div.an-timeline-head', h('div.an-panel-title', title, note), unit),
      host,
    ),
  )

  const models = an.modelList({
    onPick: (row) => an.toggleIn('models', row.id),
    columns: ['words', 'minutes', 'requests', 'latency', 'cost'],
  })

  const modelsPanel = an.panel('Models', {
    class: 'an-models-panel an-models-wide',
    body: h('div.card-content', models),
  })

  const table = an.requestsTable({ detail: 'sheet' })
  const el = h('div.an-stack', chips, overview, modelsPanel, table)
  let mode = ''

  el.update = (view) => {
    const { usage } = view.state
    const next = !view.all.length ? 'empty' : !view.rows.length ? 'none' : 'data'

    filters.update()
    chips.update(view)
    chips.parentElement.dataset.mode = next

    if (next !== mode || next === 'none') {
      mode = next
      overview.dataset.mode = next
      chips.hidden = next === 'empty'
      modelsPanel.hidden = table.hidden = next !== 'data'
      strip.hidden = next === 'empty'

      host.replaceChildren(
        next === 'data' ? chart : next === 'empty' ? an.emptyPage() : an.noMatch(),
      )
    }

    strip.update(view)
    if (next !== 'data') return

    title.textContent = `${an.metrics[usage].label} by ${view.unit}`
    note.textContent = an.startNote(view)
    unit.update(view)
    chart.update({ buckets: view.buckets, metric: usage, unit: view.unit })
    models.update({ rows: view.rows, metric: usage, filter: view.state.filter })
    table.update(view)
  }

  el.destroy = chart.destroy

  return el
}

let lastTab = 'overview'

an.variantB = function variantB(el, ctx) {
  const range = an.rangeButton()

  ctx.setActions(range)

  const build = { overview: overviewTab, usage: usageTab }
  const made = {}
  const host = h('div.an-b-host')
  let current = lastTab

  const tabs = UI2.tabs({
    label: 'Analytics',
    value: current,
    items: [
      { value: 'overview', label: 'Overview', icon: 'mic' },
      { value: 'usage', label: 'Usage', icon: 'receipt' },
    ],
    onChange: (value, dir) => {
      current = lastTab = value
      an.tip.hide()
      made[value]?.destroy()
      made[value] = build[value]()
      made[value].update(an.view())
      ctx.scroller.scrollTop = 0
      void UI2.swap(host, made[value], dir)
    },
  })

  made[current] = build[current]()
  host.append(made[current])
  el.append(h('div.an.an-b', tabs, host))

  const stop = an.onData(el, ctx, (view) => {
    range.update()
    made[current].update(view)
  })

  return () => {
    stop()
    for (const tab of Object.values(made)) tab.destroy()
  }
}

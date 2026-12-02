// C: a bento of small tiles. A tile opens in place, across the whole width, with everything about its subject.
const { h, icon, fmt, date } = UI2
const an = UI2.analytics

function tile(key, title, { span = 1, rows = 1, open, body, label }) {
  const button =
    open &&
    UI2.button({
      icon: 'maximize-2',
      variant: 'ghost',
      size: 'icon-xs',
      class: 'an-tile-open',
      ariaLabel: `Open ${label || title}`,
      onClick: () => open(key),
    })

  return h(
    'section.card.an-tile',
    {
      'data-key': key,
      'data-span': String(span),
      'data-rows': String(rows),
      'data-size': 'sm',
      'aria-label': title,
    },
    h('div.an-tile-head', h('h3.an-tile-title', title), button),
    body,
  )
}

const drills = {
  // The four number tiles merge into one panel with a tab for each.
  metric(view, shut) {
    const keys = ['words', 'minutes', 'requests', 'cost']
    const value = h('span.an-hero')
    const note = h('p.an-hero-note')
    const unit = an.unitToggle()
    const start = h('span.an-panel-note')

    const chart = an.barChart({
      height: 220,
      tipRows: an.bucketRows,
      onPick: (bucket) => an.zoom(bucket.from, bucket.to),
    })

    const facts = {
      best: an.stat('Best', null),
      average: an.stat('Average', null),
      model: an.stat('Top model', null),
    }

    const tabs = UI2.tabs({
      look: 'segmented',
      label: 'Metric',
      value: an.state().metric,
      items: keys.map((key) => ({
        value: key,
        label: an.metrics[key].label,
        icon: an.metrics[key].icon,
      })),
      onChange: (metric) => an.set({ metric }),
    })

    const body = h(
      'div.an-drill-body.an-drill-metric',
      h('div.an-drill-side', h('div', value, note), h('dl.an-drill-facts', Object.values(facts))),
      h('div.an-drill-main', h('div.an-timeline-head', start, unit), chart),
    )

    return {
      head: tabs,
      body,
      update(now) {
        const { metric } = now.state
        const item = an.metrics[metric]
        const change = an.delta(now, metric)
        const filled = now.buckets.filter((bucket) => bucket.totals[metric])

        const best = filled.reduce(
          (top, bucket) => (!top || bucket.totals[metric] > top.totals[metric] ? bucket : top),
          null,
        )

        const top = an
          .byModel(now.rows)
          .sort((a, b) => (b.totals[metric] || 0) - (a.totals[metric] || 0))[0]

        tabs.set(metric)
        an.figure(value, metric, now.totals[metric])

        note.textContent =
          change === null
            ? an.rangeNote(now)
            : `${fmt.percent(Math.abs(change))} ${change < 0 ? 'less' : 'more'} than the ${an.dayCount(now.before.from, now.before.to) === 1 ? 'day' : an.plural(an.dayCount(now.before.from, now.before.to), 'day')} before`

        facts.best.update(best ? item.short(best.totals[metric]) : '–', best ? best.label : '')

        facts.average.update(
          filled.length
            ? item.short(
                item.integer
                  ? Math.round(now.totals[metric] / filled.length)
                  : now.totals[metric] / filled.length,
              )
            : '–',
          `per active ${now.unit}`,
        )

        facts.model.update(
          top && top.totals[metric] ? top.name : '–',
          top && top.totals[metric] ? item.text(top.totals[metric]) : '',
        )

        start.textContent = `${item.label} by ${now.unit}`
        unit.update(now)
        chart.update({ buckets: now.buckets, metric, unit: now.unit })
      },
      destroy: chart.destroy,
    }
  },
  when() {
    const week = an.weekGrid()
    const note = h('p.an-panel-note')
    const body = h('div.an-drill-body.an-drill-week', week, note)

    return {
      title: 'When you dictate',
      body,
      update(view) {
        week.update(view.rows)

        const best = week.peak()

        note.textContent = best ? `Words by weekday and hour. Busiest on ${best}.` : ''
      },
    }
  },
  models() {
    let metric = 'cost'

    const list = an.modelList({
      onPick: (row) => an.toggleIn('models', row.id),
      columns: ['words', 'minutes', 'requests', 'latency', 'cost'],
    })

    const sort = UI2.toggleGroup({
      label: 'Rank by',
      size: 'xs',
      value: metric,
      items: ['cost', 'requests', 'words', 'minutes'].map((key) => ({
        value: key,
        label: an.metrics[key].label,
      })),
      onChange: (next) => {
        metric = next
        draw(an.view())
      },
    })

    const draw = (view) => list.update({ rows: view.rows, metric, filter: view.state.filter })

    return {
      title: 'Models',
      head: sort,
      body: h('div.an-drill-body.an-models-wide', list),
      update: draw,
    }
  },
  places() {
    let key = 'app'

    const list = an.placeList({
      limit: 99,
      onPick: (row) => an.toggleIn(key === 'app' ? 'apps' : 'projects', row.id),
    })

    const toggle = UI2.toggleGroup({
      label: 'Group',
      size: 'xs',
      value: key,
      items: [
        { value: 'app', label: 'Apps' },
        { value: 'project', label: 'Projects' },
      ],
      onChange: (next) => {
        key = next
        draw(an.view())
      },
    })

    const draw = (view) => {
      const chosen = view.state.filter[key === 'app' ? 'apps' : 'projects']

      list.update(
        an.byPlace(view.rows, key).map((row) => ({ ...row, picked: chosen.includes(row.id) })),
        key,
      )
    }

    return {
      title: 'Where you dictate',
      head: toggle,
      body: h('div.an-drill-body', list),
      update: draw,
    }
  },
  requests() {
    const table = an.requestsTable({ detail: 'inline', bare: true })

    return {
      title: 'Requests',
      head: table.tools,
      body: h('div.an-drill-body.an-drill-table', table),
      update: table.update,
      show: table.show,
    }
  },
}

an.variantC = function variantC(el, ctx) {
  const range = an.rangeButton()
  const filters = an.filterButton({ sheet: true })

  ctx.setActions(range, filters)

  const chips = an.chipRow()
  const grid = h('div.an-bento')
  let opened = null
  let drill = null

  /* tiles */

  let calendarMetric = 'words'
  const calendar = an.activity({ onPick: (day) => an.zoom(day, day) })
  const total = h('span.an-tile-value')
  const totalNote = h('span.an-tile-note')

  const toggle = UI2.toggleGroup({
    label: 'Calendar metric',
    size: 'xs',
    value: calendarMetric,
    items: an.calendarMetrics,
    onChange: (value) => {
      calendarMetric = value
      drawCalendar(an.view())
    },
  })

  const hero = h(
    'section.card.an-tile.an-hero-tile',
    { 'data-key': 'activity', 'data-span': '4', 'aria-label': 'Activity' },
    h('div.an-hero-head', h('div.an-hero-text', total, totalNote), toggle),
    h('div.an-activity-body', calendar, h('div.an-activity-foot', an.legend())),
  )

  const numbers = ['words', 'minutes', 'requests', 'cost'].map((key) => {
    const value = h('span.an-tile-value')
    const delta = an.deltaBadge()
    const spark = an.spark({ width: 400, height: 34 })

    const node = h(
      'button.card.an-tile.an-number-tile',
      {
        type: 'button',
        'data-key': key,
        'data-span': '1',
        'data-size': 'sm',
        'data-interactive': '',
        'aria-expanded': 'false',
        onclick: () => {
          an.set({ metric: key })
          open('metric')
        },
      },
      h(
        'span.an-tile-head',
        h('span.an-tile-title', icon(an.metrics[key].icon), an.metrics[key].label),
        delta,
      ),
      value,
      spark,
    )

    return {
      key,
      node,
      update(view) {
        an.figure(value, key, view.totals[key])
        delta.update(view, key)
        spark.update(an.sparkPoints(view.buckets, key))
      },
    }
  })

  const small = (key, title, metric) => {
    const value = h('span.an-tile-value')
    const note = h('span.an-tile-note')
    const node = tile(key, title, { body: h('div.an-small', value, note) })

    return {
      node,
      set(amount, text) {
        if (metric) an.figure(value, metric, amount)
        else value.replaceChildren(...[amount].flat())

        note.textContent = text
      },
    }
  }

  const streak = small('streak', 'Current streak')
  const best = small('best', 'Best day')
  const speed = small('speed', 'Words per minute', 'wpm')
  const latency = small('latency', 'Median latency', 'latency')
  const week = an.weekGrid()
  const peak = h('span.an-tile-note')

  const when = tile('when', 'When you dictate', {
    span: 2,
    rows: 2,
    open,
    body: h('div.an-tile-body', week, peak),
  })

  const modelList = an.modelList({ columns: ['requests'] })
  const models = tile('models', 'Models', { span: 2, open, body: h('div.an-tile-body', modelList) })
  const placeList = an.placeList({ limit: 9 })

  const places = tile('places', 'Where you dictate', {
    span: 2,
    open,
    body: h('div.an-tile-body', placeList),
  })

  const latest = h('div.an-latest')

  const latestAll = UI2.button({
    label: 'Open the table',
    variant: 'ghost',
    size: 'xs',
    iconEnd: 'arrow-right',
    onClick: () => open('requests'),
  })

  const requestCount = h('span.muted.num')

  const requests = tile('requests', 'Requests', {
    span: 4,
    open,
    body: h('div.an-tile-body', latest),
  })

  requests.querySelector('.an-tile-title').append(requestCount)
  requests.querySelector('.an-tile-open').replaceWith(latestAll)

  const tiles = () => [
    hero,
    ...(opened === 'metric' ? [drill.el] : numbers.map((item) => item.node)),
    streak.node,
    best.node,
    ...(opened === 'when' ? [drill.el] : [when]),
    speed.node,
    latency.node,
    ...(opened === 'models' ? [drill.el] : [models]),
    ...(opened === 'places' ? [drill.el] : [places]),
    ...(opened === 'requests' ? [drill.el] : [requests]),
  ]

  // Full width tiles come first in their row, so no hole is left beside them.
  function ordered() {
    const list = tiles()

    if (opened === 'when')
      list.splice(list.indexOf(streak.node), 0, ...list.splice(list.indexOf(drill.el), 1))
    if (opened === 'places')
      list.splice(list.indexOf(models), 0, ...list.splice(list.indexOf(drill.el), 1))

    return list
  }

  function arrange() {
    grid.dataset.opened = opened || ''
    UI2.flip(grid, () => grid.replaceChildren(...ordered()))
  }

  function open(key) {
    if (opened === key) return

    drill?.destroy?.()
    opened = key

    const content = drills[key](an.view())

    const shut = UI2.button({
      icon: 'minimize-2',
      variant: 'ghost',
      size: 'icon-sm',
      ariaLabel: 'Close this tile',
      onClick: close,
    })

    drill = {
      ...content,
      el: h(
        'section.card.an-tile.an-drill',
        {
          'data-key': `drill-${key}`,
          'data-size': 'sm',
          'aria-label': content.title || 'Numbers',
          tabindex: '-1',
        },
        h(
          'div.an-tile-head',
          content.title && h('h3.card-title', content.title),
          h('div.an-drill-tools', content.head, shut),
        ),
        content.body,
      ),
    }

    an.tip.hide()
    arrange()
    drill.update(an.view())
    drill.el.focus({ preventScroll: true })
    reveal(drill.el)
  }

  function close() {
    if (!opened) return

    const key = opened === 'metric' ? an.state().metric : opened

    drill.destroy?.()
    opened = null
    drill = null
    an.tip.hide()
    arrange()
    draw(an.view())

    const back = grid.querySelector(`[data-key="${key}"]`)

    ;(back?.matches('button') ? back : back?.querySelector('button'))?.focus({
      preventScroll: true,
    })
  }

  function reveal(node) {
    const box = node.getBoundingClientRect()
    const view = ctx.scroller.getBoundingClientRect()

    if (box.top < view.top || box.bottom > view.bottom)
      ctx.scroller.scrollBy({
        top: box.top - view.top - 12,
        behavior: UI2.reduced() ? 'auto' : 'smooth',
      })
  }

  grid.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && opened && !UI2.hasLayers()) {
      event.stopPropagation()
      close()
    }
  })

  /* drawing */

  function drawCalendar(view) {
    const single =
      view.range.from === view.range.to && view.state.range.preset === 'custom'
        ? view.range.from
        : null

    calendar.update({ rows: view.anyDay, metric: calendarMetric, selected: single })

    const summary = calendar.summary()
    const metric = calendarMetric === 'minutes' ? 'minutes' : calendarMetric

    an.figure(total, metric, summary.total)
    totalNote.textContent = `${{ words: 'words', dictations: 'dictations', minutes: 'talking' }[calendarMetric]} in the last 12 months${summary.active ? `, on ${an.plural(summary.active, 'day')}` : ''}`

    best.set(
      summary.best ? fmt.date(summary.best.day) : '–',
      summary.best ? an.metrics[calendarMetric].text(summary.best.value) : 'No dictations',
    )
  }

  function drawLatest(view) {
    const model = (row) => an.modelInfo(row.model)

    latest.replaceChildren(
      ...view.rows.slice(0, 5).map((row) =>
        h(
          'button.an-latest-row',
          {
            type: 'button',
            'aria-label': `Open request ${row.id}, ${model(row).name}`,
            onclick: () => {
              open('requests')
              drill.show(row)
            },
          },
          UI2.logo(model(row).logo),
          h('span.truncate', model(row).name),
          UI2.badge(an.kindName(row.kind), {
            variant: row.kind === 'transcription' ? 'secondary' : 'outline',
            icon: an.kindIcon(row.kind),
          }),
          h('span.truncate.muted', an.placeName('app', row.app)),
          h('span.num.muted', an.ms(row.elapsedMs)),
          h('span.num', row.costUsd === null ? '–' : `$${row.costUsd.toFixed(5)}`),
          h('span.num.muted', `${fmt.date(row.at)}, ${fmt.time(row.at)}`),
        ),
      ),
    )

    requestCount.textContent = fmt.int(view.rows.length)
  }

  const blank = h('section.card.an-tile', { 'data-key': 'blank', 'data-span': '4' })
  let mode = ''

  function draw(view) {
    const next = !view.all.length ? 'empty' : !view.rows.length ? 'none' : 'data'

    range.update()
    filters.update()
    chips.update(view)
    drawCalendar(view)
    streak.set(an.days(view.streaks.current), `Longest ${an.plural(view.streaks.longest, 'day')}`)

    if (next !== 'data') {
      if (opened) {
        drill.destroy?.()
        opened = drill = null
      }

      mode = next
      blank.replaceChildren(next === 'empty' ? an.emptyPage() : an.noMatch())
      UI2.flip(grid, () => grid.replaceChildren(hero, blank))

      return
    }

    if (mode !== 'data') {
      mode = 'data'
      arrange()
    }

    for (const item of numbers) item.update(view)

    const scope =
      view.state.range.preset === 'custom' ? 'In this range' : an.rangeLabel(view.state.range)

    speed.set(view.totals.wpm, scope)

    latency.set(
      view.totals.latency,
      view.totals.slow === null ? scope : `95% under ${an.ms(view.totals.slow)}`,
    )

    week.update(view.rows)

    const top = week.peak()

    peak.textContent = top ? `Busiest on ${top}` : ''
    modelList.update({ rows: view.rows, metric: 'cost', filter: view.state.filter })
    placeList.update(an.byPlace(view.rows, 'app').slice(0, an.placesBeside(view.rows)))
    drawLatest(view)
    drill?.update(view)
  }

  el.append(h('div.an.an-c', chips, grid))

  const stop = an.onData(el, ctx, draw)

  return () => {
    stop()
    drill?.destroy?.()
  }
}

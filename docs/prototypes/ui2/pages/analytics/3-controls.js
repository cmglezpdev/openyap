// Date range, filters, chips, pickers, dual slider, and the prototype data switch.
const { h, icon, fmt, date } = UI2
const an = UI2.analytics

/* ---------- date range ---------- */

const months = Array.from({ length: 12 }, (_, index) =>
  new Date(2024, index, 1).toLocaleDateString('en-US', { month: 'long' }).toLowerCase(),
)

// Reads what people type: 2026-11-30, 11/30/2026, Nov 30, 2026, Nov 30.
function readDate(text) {
  const value = text.trim()

  if (!value) return null

  const iso = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  const slash = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  const pad = (part) => part.padStart(2, '0')
  let day = null

  if (iso) day = `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`
  else if (slash) day = `${slash[3]}-${pad(slash[1])}-${pad(slash[2])}`
  else {
    // Date.parse accepts "rubbish, 2026", so the month name is read here.
    const named = value.match(/^([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?$/i)
    const month = named ? months.findIndex((name) => name.startsWith(named[1].toLowerCase())) : -1

    if (month < 0) return null

    day = `${named[3] || date.today().slice(0, 4)}-${pad(String(month + 1))}-${pad(named[2])}`
  }

  // The round trip refuses Feb 31.
  return date.iso(date.parse(day)) === day ? day : null
}

function rangePanel(close, popover) {
  const view = an.view()
  const today = date.today()
  let range = { from: view.range.from, to: view.range.to }
  let preset = an.state().range.preset
  let picking = false

  const pick = (value) => {
    if (value === 'custom') {
      preset = 'custom'
      paintPresets()
      fields.from.focus()
      fields.from.select()

      return
    }

    an.setRange({ preset: value })
    close()
  }

  const options = [...an.presets, { value: 'custom', label: 'Custom' }].map((item) =>
    h(
      'button.option',
      { type: 'button', role: 'radio', 'data-value': item.value, onclick: () => pick(item.value) },
      h('span.option-body', item.label),
      icon('check', { class: 'option-check' }),
    ),
  )

  const presets = h(
    'div.an-range-presets',
    { role: 'radiogroup', 'aria-label': 'Presets' },
    options,
  )

  function paintPresets() {
    for (const node of options) {
      const on = node.dataset.value === preset

      node.setAttribute('aria-checked', String(on))
      node.setAttribute('aria-selected', String(on))
      node.tabIndex = on ? 0 : -1
      if (on) node.dataset.autofocus = ''
    }
  }

  presets.addEventListener('keydown', (event) => {
    const index = options.indexOf(document.activeElement)
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]

    if (!step || index < 0) return

    event.preventDefault()
    options[(index + step + options.length) % options.length].focus()
  })

  const calendar = UI2.rangeCalendar({
    from: range.from,
    to: range.to,
    max: today,
    // Two months fit from 560 px of window, because the presets move above them there.
    months: UI2.win().clientWidth < 560 ? 1 : 2,
    onChange: (next) => {
      picking = false
      range = next
      setCustom()
      fill()
    },
    onPreview: (next) => {
      picking = Boolean(next)

      if (next && ready) {
        setCustom()
        fill(next)
      }
    },
  })

  const fields = {}
  let ready = false

  for (const [key, label] of [
    ['from', 'Start'],
    ['to', 'End'],
  ]) {
    fields[key] = UI2.input({
      label,
      placeholder: 'Nov 30, 2026',
      onInput: (text) => {
        const day = readDate(text)

        fields[key].setAttribute('aria-invalid', String(!day || day > today))

        if (day && day <= today) {
          range = { ...range, [key]: day }
          setCustom()
          if (range.from <= range.to) calendar.set(range)
        }

        check()
      },
      // Closing moves the focus to the button, and the same key press would open it again.
      onEnter: (_, event) => {
        event.preventDefault()
        apply()
      },
    })

    fields[key].addEventListener('blur', () => {
      if (readDate(fields[key].value)) fields[key].value = fmt.dateYear(range[key])
    })
  }

  const count = h('span.muted.num', { 'aria-live': 'polite' })
  const button = UI2.button({ label: 'Apply', onClick: apply, iconEnd: 'corner-down-left' })

  function setCustom() {
    preset = 'custom'
    paintPresets()
  }

  function fill(shown = range) {
    for (const key of ['from', 'to']) {
      fields[key].value = fmt.dateYear(shown[key])
      fields[key].removeAttribute('aria-invalid')
    }

    check(shown)
  }

  function check(shown = range) {
    const wrong = ['from', 'to'].some((key) => fields[key].getAttribute('aria-invalid') === 'true')
    const reversed = shown.from > shown.to

    if (reversed) fields.to.setAttribute('aria-invalid', 'true')

    button.disabled = wrong || reversed

    count.textContent = reversed
      ? 'Ends before it starts'
      : an.plural(an.dayCount(shown.from, shown.to), 'day')
  }

  function apply() {
    if (button.disabled || picking) return
    if (preset === 'custom') an.setRange({ preset: 'custom', ...range })

    close()
  }

  paintPresets()
  fill()
  ready = true

  return h(
    'div.an-range',
    presets,
    h(
      'div.an-range-main',
      calendar,
      h(
        'div.an-range-foot',
        h('label.an-range-field', h('span', 'Start'), fields.from),
        h('label.an-range-field', h('span', 'End'), fields.to),
        h('div.an-range-apply', count, button),
      ),
    ),
  )
}

an.rangeButton = function rangeButton() {
  const label = h('span.truncate')

  const el = h(
    'button.btn.an-range-btn',
    { type: 'button', 'data-variant': 'outline', 'aria-haspopup': 'dialog', 'data-test': 'range' },
    icon('calendar-days'),
    label,
    icon('chevron-down', { class: 'an-chevron' }),
  )

  el.addEventListener('click', () => {
    const narrow = UI2.win().clientWidth < 740

    UI2.popover(el, (close) => rangePanel(close), {
      align: 'end',
      pad: false,
      label: 'Date range',
      class: `an-range-pop${narrow ? ' an-range-narrow' : ''}`,
    })
  })

  el.update = () => {
    const text = an.rangeLabel(an.state().range)

    if (label.textContent !== text) {
      label.textContent = text
      el.setAttribute('aria-label', `Date range, ${text}`)

      void UI2.animate(
        label,
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 240 },
      )
    }
  }

  return el
}

/* ---------- multi pickers ---------- */

// What each list filter offers, with counts from the date range.
const lists = {
  models: {
    label: 'Models',
    all: 'All models',
    noun: 'model',
    key: 'model',
    item: (id) => {
      const model = an.modelInfo(id)

      return { label: model.name, description: model.id, logo: model.logo }
    },
  },
  apps: {
    label: 'App',
    all: 'All apps',
    noun: 'app',
    key: 'app',
    item: (id) => ({
      label: an.placeName('app', id),
      icon: id === an.NONE ? 'minus' : 'app-window',
    }),
  },
  projects: {
    label: 'Project',
    all: 'All projects',
    noun: 'project',
    key: 'project',
    item: (id) => ({
      label: an.placeName('project', id),
      icon: id === an.NONE ? 'minus' : 'folder',
    }),
  },
}

function listItems(name) {
  const view = an.view()
  const chosen = view.state.filter[name]
  const counts = an.groupBy(view.inRange, (row) => row[lists[name].key])

  for (const id of chosen) if (!counts.has(id)) counts.set(id, [])

  return [...counts]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([id, rows]) => ({
      value: id,
      ...lists[name].item(id),
      hint: fmt.int(rows.length),
      selected: chosen.includes(id),
    }))
}

an.multiList = function multiList(name, maxHeight = 260) {
  const command = UI2.command({
    items: listItems(name),
    multiple: true,
    placeholder: `Search ${lists[name].noun}s`,
    empty: 'Nothing matches',
    maxHeight,
    onSelect: (item) => {
      an.toggleIn(name, item.value)
      command.setItems(listItems(name))
    },
  })

  command.el.update = () => command.setItems(listItems(name))

  return command.el
}

function pickerField(name) {
  const value = h('span.select-value')

  const el = h(
    'button.select',
    { type: 'button', 'aria-haspopup': 'listbox', 'data-test': `pick-${name}` },
    value,
    icon('chevrons-up-down', { class: 'select-chevron' }),
  )

  el.addEventListener('click', () =>
    UI2.popover(el, an.multiList(name), {
      pad: false,
      align: 'start',
      width: name === 'models' ? 320 : 260,
      label: lists[name].label,
    }),
  )

  el.update = () => {
    const chosen = an.state().filter[name]
    const items = chosen.slice(0, 3).map((id) => lists[name].item(id))

    el.setAttribute(
      'aria-label',
      `${lists[name].label}, ${chosen.length ? `${chosen.length} chosen` : 'all'}`,
    )

    if (!chosen.length) value.replaceChildren(lists[name].all)
    else if (chosen.length === 1)
      value.replaceChildren(
        ...[items[0].logo && UI2.logo(items[0].logo), h('span.truncate', items[0].label)].filter(
          Boolean,
        ),
      )
    else
      value.replaceChildren(
        ...(name === 'models'
          ? [
              h(
                'span.an-logos',
                items.map((item) => UI2.logo(item.logo)),
              ),
            ]
          : []),
        an.plural(chosen.length, lists[name].noun),
      )
  }

  return el
}

/* ---------- dual slider with a small histogram ---------- */

function niceTop(max) {
  const power = 10 ** Math.floor(Math.log10(max || 1))

  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((step) => step * power >= max) * power
}

an.dualSlider = function dualSlider({ label, values, format, value, onInput }) {
  const top = niceTop(Math.max(...values, 0))
  const step = top / 100
  const bins = new Array(28).fill(0)

  for (const item of values) bins[Math.min(27, Math.floor((item / top) * 28))] += 1

  const peak = Math.max(...bins)

  const bars = bins.map((count) =>
    h('i', { style: { height: count ? `${Math.max(7, (count / peak) * 100)}%` : '0' } }),
  )

  const output = h('output.num.muted')
  const fill = h('span.an-dual-fill')
  let range = value ? [...value] : [0, top]
  let el = null

  const thumbs = [0, 1].map((index) =>
    h('button.an-dual-thumb', {
      type: 'button',
      role: 'slider',
      'aria-label': `${label}, ${index ? 'most' : 'least'}`,
      'aria-valuemin': '0',
      'aria-valuemax': String(top),
    }),
  )

  const track = h('div.an-dual-track', h('span.an-dual-line'), fill, thumbs)

  el = h(
    'div.an-dual',
    h('div.an-dual-head', h('span', label), output),
    h('div.an-dual-bars', { 'aria-hidden': 'true' }, bars),
    track,
  )

  function paint() {
    fill.style.left = `${(range[0] / top) * 100}%`
    fill.style.right = `${100 - (range[1] / top) * 100}%`

    thumbs.forEach((thumb, index) => {
      thumb.style.left = `${(range[index] / top) * 100}%`
      thumb.setAttribute('aria-valuenow', String(range[index]))
      thumb.setAttribute('aria-valuetext', format(range[index]))
    })

    bars.forEach((bar, index) => {
      const on = (index + 1) / 28 > range[0] / top && index / 28 < range[1] / top

      if (on) bar.dataset.on = ''
      else delete bar.dataset.on
    })

    el.dataset.any = String(full())

    output.textContent = full()
      ? 'Any'
      : range[1] >= top
        ? `From ${format(range[0])}`
        : range[0] <= 0
          ? `Up to ${format(range[1])}`
          : `${format(range[0])} to ${format(range[1])}`
  }

  const full = () => range[0] <= 0 && range[1] >= top

  function set(index, raw) {
    const next = Math.round(Math.max(0, Math.min(top, raw)) / step) * step
    const limited = index ? Math.max(next, range[0] + step) : Math.min(next, range[1] - step)

    if (Math.abs(limited - range[index]) < step / 2) return

    range[index] = Number(limited.toPrecision(6))
    paint()
    onInput(full() ? null : [range[0], range[1] >= top ? Infinity : range[1]])
  }

  const at = (event) => {
    const box = track.getBoundingClientRect()

    return ((event.clientX - box.left) / box.width) * top
  }

  track.addEventListener('pointerdown', (event) => {
    event.preventDefault()

    const spot = at(event)
    const index = Math.abs(spot - range[0]) < Math.abs(spot - range[1]) ? 0 : 1
    const move = (next) => set(index, at(next))

    track.setPointerCapture(event.pointerId)
    thumbs[index].focus({ preventScroll: true })
    thumbs[index].dataset.drag = ''
    set(index, spot)
    track.addEventListener('pointermove', move)

    track.addEventListener(
      'lostpointercapture',
      () => {
        track.removeEventListener('pointermove', move)
        delete thumbs[index].dataset.drag
      },
      { once: true },
    )
  })

  thumbs.forEach((thumb, index) =>
    thumb.addEventListener('keydown', (event) => {
      const size = event.shiftKey ? 10 : 1

      const next = {
        ArrowRight: range[index] + step * size,
        ArrowUp: range[index] + step * size,
        ArrowLeft: range[index] - step * size,
        ArrowDown: range[index] - step * size,
        Home: 0,
        End: top,
      }[event.key]

      if (next === undefined) return

      event.preventDefault()
      set(index, next)
    }),
  )

  el.set = (next) => {
    range = next ? [next[0], Math.min(next[1], top)] : [0, top]
    paint()
  }

  el.set(value)

  return el
}

/* ---------- filters ---------- */

const field = (label, control) => h('div.an-field', h('span.label', label), control)

// The form, used in a popover (A, B) and in a side sheet (C). inlineModels lists the models without a nested popover.
an.filterForm = function filterForm({ inlineModels, openMore } = {}) {
  const view = an.view()
  const filter = view.state.filter

  const kind = UI2.toggleGroup({
    label: 'Kind',
    value: filter.kind,
    size: 'sm',
    class: 'an-fill',
    items: [
      { value: 'all', label: 'All' },
      { value: 'transcription', label: 'Transcription' },
      { value: 'cleanup', label: 'Cleanup' },
    ],
    onChange: (value) => an.setFilter({ kind: value }),
  })

  const cost = UI2.toggleGroup({
    label: 'Cost',
    value: filter.cost,
    size: 'sm',
    class: 'an-fill',
    items: [
      { value: 'all', label: 'All' },
      { value: 'known', label: 'Recorded' },
      { value: 'unknown', label: 'Not recorded' },
    ],
    onChange: (value) => an.setFilter({ cost: value }),
  })

  const pickers = [
    inlineModels ? null : pickerField('models'),
    pickerField('apps'),
    pickerField('projects'),
  ].filter(Boolean)

  const models = inlineModels && an.multiList('models', 216)

  const sliders = Object.entries(an.numbers).map(([key, item]) => {
    const values = view.all.map(item.get).filter((value) => value !== null)

    const node = an.dualSlider({
      label: item.label,
      values: values.length ? values : [1],
      format: item.format,
      value: filter.num[key],
      onInput: (range) => {
        const num = { ...an.state().filter.num }

        if (range) num[key] = range
        else delete num[key]

        an.setFilter({ num })
      },
    })

    node.key = key

    return node
  })

  const ranges = h('div.an-sliders', sliders)
  const shown = openMore || Object.keys(filter.num).length > 0

  const more = h(
    'button.an-more',
    { type: 'button', 'aria-expanded': String(shown) },
    icon('chevron-right'),
    'Ranges',
    h('span.muted', 'cost, length, latency, words'),
  )

  ranges.hidden = !shown

  more.addEventListener('click', () => {
    const open = ranges.hidden

    more.setAttribute('aria-expanded', String(open))

    void UI2.collapse(ranges, open).then(() => {
      if (open)
        ranges.scrollIntoView({ block: 'nearest', behavior: UI2.reduced() ? 'auto' : 'smooth' })
    })
  })

  const count = h('span.num', { 'aria-live': 'polite' })

  const reset = UI2.button({
    label: 'Reset',
    variant: 'ghost',
    size: 'sm',
    onClick: an.resetFilter,
  })

  const body = h(
    'div.an-filters-body',
    field('Kind', kind),
    ...(models
      ? [h('div.an-field', h('span.label', 'Models'), h('div.an-inline-list', models))]
      : [field('Models', pickers[0])]),
    h('div.an-pair', field('App', pickers.at(-2)), field('Project', pickers.at(-1))),
    field('Cost', cost),
    more,
    ranges,
  )

  const foot = h('div.an-filters-foot', count, reset)
  const el = h('div.an-filters', body, foot)

  el.update = () => {
    const now = an.view()

    kind.set(now.state.filter.kind)
    cost.set(now.state.filter.cost)
    for (const picker of pickers) picker.update()

    models?.update()
    for (const slider of sliders) slider.set(now.state.filter.num[slider.key])

    count.replaceChildren(
      h('b', fmt.int(now.rows.length)),
      ` of ${an.plural(now.inRange.length, 'request')}`,
    )

    reset.disabled = !an.filterCount(now.state.filter)
  }

  el.update()

  return el
}

an.filterButton = function filterButton({ sheet, align = 'end' } = {}) {
  const count = h('span.an-count')

  const el = h(
    'button.btn.an-filter-btn',
    {
      type: 'button',
      'data-variant': 'outline',
      'aria-haspopup': 'dialog',
      'data-test': 'filters',
    },
    icon('list-filter'),
    h('span', 'Filters'),
    count,
  )

  let form = null
  let stop = null

  const closed = () => {
    stop?.()
    form = null
  }

  el.addEventListener('click', () => {
    stop?.()
    form = an.filterForm({ inlineModels: sheet, openMore: sheet })
    stop = an.on(() => form?.update())

    if (sheet) an.sheet({ title: 'Filters', body: form, onClose: closed, size: 'narrow' })
    else if (
      !UI2.popover(el, form, {
        align,
        pad: false,
        width: 348,
        class: 'an-filters-pop',
        label: 'Filters',
        onClose: closed,
      })
    )
      closed()
  })

  el.update = () => {
    const active = an.filterCount(an.state().filter)

    count.textContent = active ? String(active) : ''
    count.hidden = !active
    el.setAttribute('aria-label', active ? `Filters, ${active} active` : 'Filters')
  }

  return el
}

/* ---------- active filters ---------- */

function activeFilters() {
  const { filter, before, range } = an.state()
  const chips = []
  const drop = (name, id) => () => an.toggleIn(name, id)

  if (before)
    chips.push({
      key: 'zoom',
      label: an.rangeLabel(range),
      icon: 'calendar-days',
      remove: an.unzoom,
    })
  if (filter.kind !== 'all')
    chips.push({
      key: 'kind',
      label: an.kindName(filter.kind),
      icon: an.kindIcon(filter.kind),
      remove: () => an.setFilter({ kind: 'all' }),
    })

  for (const id of filter.models) {
    const model = an.modelInfo(id)

    chips.push({
      key: `model ${id}`,
      label: model.name,
      icon: () => UI2.logo(model.logo),
      remove: drop('models', id),
    })
  }

  for (const id of filter.apps)
    chips.push({
      key: `app ${id}`,
      label: an.placeName('app', id),
      icon: 'app-window',
      remove: drop('apps', id),
    })
  for (const id of filter.projects)
    chips.push({
      key: `project ${id}`,
      label: an.placeName('project', id),
      icon: 'folder',
      remove: drop('projects', id),
    })

  if (filter.cost !== 'all')
    chips.push({
      key: 'cost',
      label: filter.cost === 'known' ? 'Cost recorded' : 'No cost recorded',
      icon: 'circle-dollar-sign',
      remove: () => an.setFilter({ cost: 'all' }),
    })

  for (const [key, [low, high]] of Object.entries(filter.num)) {
    const { label, format } = an.numbers[key]

    const text =
      high === Infinity
        ? `from ${format(low)}`
        : low <= 0
          ? `up to ${format(high)}`
          : `${format(low)} to ${format(high)}`

    chips.push({
      key: `num ${key}`,
      label: `${label} ${text}`,
      icon: 'sliders-horizontal',
      remove: () => {
        const num = { ...an.state().filter.num }

        delete num[key]
        an.setFilter({ num })
      },
    })
  }

  return chips
}

// A row that takes no room until something is filtered.
// With lead (a button) the row always shows.
an.chipRow = function chipRow({ lead } = {}) {
  const list = h('div.an-chips-list')
  const count = h('span.an-chips-count.num')
  const row = h('div.an-chips-row', lead, list, count)
  const el = h('div.an-chips', { role: 'group', 'aria-label': 'Active filters' }, row)
  let open = Boolean(lead)

  el.hidden = !lead

  el.update = (view) => {
    const chips = activeFilters()

    if (chips.length || lead) {
      UI2.flip(list, () => {
        const old = new Map([...list.children].map((node) => [node.dataset.key, node]))

        const nodes = chips.map((item) => {
          const kept = old.get(item.key)

          if (kept && kept.dataset.label === item.label) return kept

          const node = UI2.chip(item.label, {
            icon: typeof item.icon === 'function' ? item.icon() : item.icon,
            onRemove: item.remove,
          })

          node.dataset.key = item.key
          node.dataset.label = item.label

          return node
        })

        if (chips.length > 1)
          nodes.push(
            old.get('clear') ||
              h(
                'button.btn',
                {
                  type: 'button',
                  'data-key': 'clear',
                  'data-variant': 'ghost',
                  'data-size': 'xs',
                  onclick: () => {
                    const { before } = an.state()

                    an.resetFilter()
                    if (before) an.unzoom()
                  },
                },
                'Clear all',
              ),
          )

        list.replaceChildren(...nodes)
      })

      count.textContent =
        view.rows.length === view.inRange.length
          ? an.plural(view.rows.length, 'request')
          : `${fmt.int(view.rows.length)} of ${an.plural(view.inRange.length, 'request')}`
    }

    if (!lead && open !== chips.length > 0) {
      open = chips.length > 0
      void UI2.collapse(el, open)
    }
  }

  return el
}

/* ---------- side sheet ---------- */

// The kit has no Sheet. This is its dialog against the right edge of the window.
an.sheet = function sheet({ title, body, onClose, size, head }) {
  const close = UI2.button({ icon: 'x', variant: 'ghost', size: 'icon-sm', ariaLabel: 'Close' })
  const name = h('h2.an-sheet-title', title)

  const dialog = UI2.dialog({
    frame: true,
    label: title,
    class: `an-sheet${size ? ` an-sheet-${size}` : ''}`,
    body: [h('header.an-sheet-head', name, head, close), h('div.an-sheet-body', body)],
    onClose,
  })

  dialog.el.parentElement.classList.add('an-sheet-overlay')
  close.addEventListener('click', () => dialog.close('button'))

  return { ...dialog, setTitle: (text) => (name.textContent = text) }
}

/* ---------- prototype only ---------- */

// Adds a Data switch to the prototype bar. Returns a cleanup.
an.dataSwitch = function dataSwitch() {
  const row = document.querySelector('.pb-row')

  if (!row) return () => {}

  row.querySelector('[data-analytics]')?.remove()

  const buttons = Object.entries(an.datasets).map(([id, item]) =>
    h('button', { type: 'button', 'data-value': id, onclick: () => an.setData(id) }, item.label),
  )

  const group = h(
    'div.pb-group',
    { role: 'group', 'aria-label': 'Data', 'data-analytics': true },
    h('span', 'Data'),
    buttons,
  )

  const paint = () => {
    for (const button of buttons)
      button.setAttribute('aria-pressed', String(button.dataset.value === an.state().data))
  }

  paint()
  row.insertBefore(group, row.querySelector('.pb-end'))

  const stop = an.on(paint)

  return () => {
    stop()
    group.remove()
  }
}

// The requests table, with TanStack Table's ideas: sorting, column visibility and order, pagination, row detail.
const { h, icon, fmt } = UI2
const an = UI2.analytics

const dash = () => h('span.muted', '–')
const orDash = (value, draw) => (value === null || value === undefined ? dash() : draw(value))

const columns = {
  time: {
    label: 'Time',
    sort: (row) => row.at,
    fixed: true,
    cell: (row) =>
      h('span.an-time', h('span', fmt.date(row.at)), h('span.muted', fmt.time(row.at))),
  },
  model: {
    label: 'Model',
    sort: (row) => an.modelInfo(row.model).name,
    cell: (row) => {
      const model = an.modelInfo(row.model)

      return h('span.an-model-cell', UI2.logo(model.logo), h('span.truncate', model.name))
    },
  },
  kind: {
    label: 'Kind',
    sort: (row) => row.kind,
    cell: (row) =>
      UI2.badge(an.kindName(row.kind), {
        variant: row.kind === 'transcription' ? 'secondary' : 'outline',
        icon: an.kindIcon(row.kind),
      }),
  },
  app: {
    label: 'App',
    sort: (row) => an.placeName('app', row.app),
    cell: (row) => (row.app === an.NONE ? h('span.muted', 'Not pasted') : row.app),
  },
  project: {
    label: 'Project',
    sort: (row) => (row.project === an.NONE ? null : row.project),
    cell: (row) => (row.project === an.NONE ? dash() : row.project),
  },
  text: { label: 'Text', cell: (row) => h('span.an-text-cell.truncate.muted', row.text) },
  words: { label: 'Words', num: true, sort: (row) => row.words, cell: (row) => fmt.int(row.words) },
  audio: {
    label: 'Audio',
    num: true,
    sort: (row) => row.audioSeconds,
    cell: (row) => orDash(row.audioSeconds, (v) => `${v.toFixed(1)} s`),
  },
  tokens: {
    label: 'Tokens',
    num: true,
    sort: (row) => (row.inputTokens === null ? null : row.inputTokens + row.outputTokens),
    cell: (row) => orDash(row.inputTokens, (v) => `${fmt.int(v)} / ${fmt.int(row.outputTokens)}`),
  },
  latency: {
    label: 'Latency',
    num: true,
    sort: (row) => row.elapsedMs,
    cell: (row) => orDash(row.elapsedMs, an.ms),
  },
  // The same number of decimals in every row, so the points line up.
  cost: {
    label: 'Cost',
    num: true,
    sort: (row) => row.costUsd,
    cell: (row) => orDash(row.costUsd, (v) => `$${v.toFixed(5)}`),
  },
}

const defaults = () => ({
  order: Object.keys(columns),
  hidden: ['project', 'text', 'tokens'],
  sort: { key: 'time', dir: 'desc' },
  size: 10,
})

const storageKey = 'openyap.ui2.analytics.table'

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    const base = defaults()

    if (
      !saved ||
      saved.order?.length !== base.order.length ||
      !saved.order.every((key) => columns[key])
    )
      return base

    return { ...base, ...saved }
  } catch {
    return defaults()
  }
}

/* ---------- row detail ---------- */

const fact = (label, value, options = {}) =>
  h(
    'div.an-fact',
    { 'data-wide': options.wide },
    h('dt', label),
    h(
      'dd',
      { class: options.class },
      value,
      options.copy &&
        UI2.copyButton(options.copy, { size: 'icon-2xs', label: `Copy ${label.toLowerCase()}` }),
    ),
  )

// One request, plus the other request of the same dictation.
an.detail = function detail(row, rows, onOther) {
  const model = an.modelInfo(row.model)

  const other =
    row.sessionId && rows.find((item) => item.sessionId === row.sessionId && item.id !== row.id)

  const raw = row.kind === 'transcription' && other

  return h(
    'div.an-detail',
    h(
      'div.an-detail-main',
      h(
        'div.an-detail-text',
        { 'data-raw': raw ? '' : undefined },
        h(
          'div.an-detail-label',
          raw
            ? 'Raw transcript, before cleanup'
            : row.kind === 'cleanup'
              ? 'Cleaned text'
              : 'Transcript',
          UI2.copyButton(row.text, { size: 'icon-xs', label: 'Copy text' }),
        ),
        h('p', row.text),
      ),
      other &&
        onOther &&
        h(
          'button.an-other',
          { type: 'button', onclick: () => onOther(other) },
          icon(an.kindIcon(other.kind)),
          h('span.truncate', h('span.muted', 'Same dictation  '), an.modelInfo(other.model).name),
          h('span.num.muted', an.ms(other.elapsedMs)),
          icon('chevron-right'),
        ),
    ),
    h(
      'dl.an-facts',
      fact(
        'Model',
        h(
          'span.an-model-cell',
          UI2.logo(model.logo),
          model.name,
          h('span.muted.truncate', row.model),
        ),
        { wide: true },
      ),
      fact('Provider', row.provider === 'gateway' ? 'Vercel AI Gateway' : 'OpenAI-compatible'),
      fact('Time', `${UI2.fmt.dateYear(row.at)}, ${new Date(row.at).toLocaleTimeString('en-US')}`),
      fact(
        'Pasted in',
        row.app === an.NONE
          ? 'Not pasted'
          : row.project === an.NONE
            ? row.app
            : `${row.app} / ${row.project}`,
      ),
      fact('Cost', an.moneyExact(row.costUsd), { class: 'num' }),
      fact('Latency', an.ms(row.elapsedMs), { class: 'num' }),
      row.audioSeconds !== null &&
        fact('Audio', `${row.audioSeconds.toFixed(2)} s`, { class: 'num' }),
      fact('Words', fmt.int(row.words), { class: 'num' }),
      row.inputTokens !== null &&
        fact('Tokens in / out', `${fmt.int(row.inputTokens)} / ${fmt.int(row.outputTokens)}`, {
          class: 'num',
        }),
      row.audioSeconds !== null &&
        row.audioSeconds > 0 &&
        fact('Speed', `${Math.round(row.words / (row.audioSeconds / 60))} words per minute`, {
          class: 'num',
        }),
      fact('Request', `#${row.id}`, { class: 'num' }),
      row.sessionId &&
        fact('Session', h('span.mono.truncate', row.sessionId.slice(0, 8)), {
          copy: row.sessionId,
        }),
    ),
  )
}

/* ---------- table ---------- */

// requestsTable({ detail: 'inline' | 'sheet' }).update(view)
// With bare, the caller draws the heading and places `tools`.
an.requestsTable = function requestsTable({ detail = 'inline', title = 'Requests', bare } = {}) {
  let config = load()
  let rows = []
  let all = []
  let page = 0
  let open = null
  let sheet = null

  const save = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(config))
    } catch {
      // Private storage is off. The table still works.
    }
  }

  const visible = () => config.order.filter((key) => !config.hidden.includes(key))
  const heading = h('h3.card-title', title)
  const total = h('span.num.muted')

  const columnsButton = UI2.button({
    label: 'Columns',
    icon: 'columns-3',
    variant: 'outline',
    size: 'sm',
    attrs: { 'aria-haspopup': 'menu', 'data-test': 'columns' },
  })

  columnsButton.addEventListener('click', () =>
    UI2.menu(
      columnsButton,
      () => [
        { heading: 'Columns' },
        ...config.order.map((key) => ({
          label: columns[key].label,
          checked: !config.hidden.includes(key),
          disabled: columns[key].fixed,
          onSelect: () => {
            config.hidden = config.hidden.includes(key)
              ? config.hidden.filter((item) => item !== key)
              : [...config.hidden, key]

            save()
            paint()
          },
        })),
        '-',
        {
          label: 'Reset columns',
          icon: 'rotate-ccw',
          keepOpen: false,
          onSelect: () => {
            config = { ...defaults(), size: config.size }
            save()
            paint()
          },
        },
      ],
      { align: 'end' },
    ),
  )

  const head = h('thead')
  const body = h('tbody')
  const table = h('table.table.an-table', { 'aria-label': title }, head, body)

  const wrap = h(
    'div.table-wrap.an-table-wrap',
    { tabindex: '0', role: 'region', 'aria-label': `${title} table` },
    table,
  )

  const info = h('span.muted.num', { 'aria-live': 'polite' })
  const pages = h('span.muted.num')

  const step = (name, label, go) =>
    UI2.button({
      icon: name,
      variant: 'outline',
      size: 'icon-sm',
      ariaLabel: label,
      onClick: () => {
        page = go()
        open = null
        paint(true)
      },
    })

  const last = () => Math.max(0, Math.ceil(rows.length / config.size) - 1)
  const first = step('chevrons-left', 'First page', () => 0)
  const back = step('chevron-left', 'Previous page', () => page - 1)
  const next = step('chevron-right', 'Next page', () => page + 1)
  const end = step('chevrons-right', 'Last page', last)

  const size = UI2.select({
    label: 'Rows per page',
    size: 'sm',
    value: String(config.size),
    options: ['10', '25', '50', '100'].map((value) => ({ value, label: value })),
    onChange: (value) => {
      config.size = Number(value)
      page = 0
      save()
      paint(true)
    },
  })

  const foot = h(
    'div.an-table-foot',
    info,
    h('label.an-page-size', h('span.muted', 'Rows'), size),
    h('div.an-pager', pages, h('span.an-pager-buttons', first, back, next, end)),
  )

  const el = h(
    'section.an-requests',
    { 'aria-label': title },
    !bare && h('div.an-table-head', h('div.an-table-title', heading, total), columnsButton),
    wrap,
    foot,
  )

  el.tools = columnsButton
  el.show = goTo

  function sorted() {
    const { key, dir } = config.sort
    const read = columns[key].sort
    const sign = dir === 'asc' ? 1 : -1

    return [...rows].sort((a, b) => {
      const x = read(a)
      const y = read(b)

      // Empty values stay last in both directions.
      if (x === null || y === null) return (x === null) - (y === null) || b.at - a.at
      if (x === y) return b.at - a.at

      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sign
    })
  }

  function sortBy(key) {
    const { sort } = config
    const firstDir = columns[key].num || key === 'time' ? 'desc' : 'asc'
    const other = firstDir === 'desc' ? 'asc' : 'desc'

    config.sort =
      sort.key !== key
        ? { key, dir: firstDir }
        : sort.dir === firstDir
          ? { key, dir: other }
          : { key: 'time', dir: 'desc' }

    page = 0
    open = null
    save()
    paint(true)
  }

  function moveColumn(key, before) {
    const list = config.order.filter((item) => item !== key)

    list.splice(before === null ? list.length : list.indexOf(before), 0, key)
    config.order = list
    save()
    paint()
  }

  // Drag a header to reorder. The keyboard way is Alt with an arrow key.
  function draggable(th, key) {
    th.addEventListener('pointerdown', (event) => {
      if (event.button) return

      const startX = event.clientX
      let dragging = false
      let target

      const move = (nextEvent) => {
        if (!dragging && Math.abs(nextEvent.clientX - startX) < 6) return

        if (!dragging) {
          dragging = true
          th.setPointerCapture(nextEvent.pointerId)
          th.dataset.dragging = ''
        }

        th.style.setProperty('--drag', `${nextEvent.clientX - startX}px`)
        target = undefined

        const heads = [...head.querySelectorAll('th')]

        for (const node of heads) delete node.dataset.drop

        const after = heads.find(
          (node) =>
            node !== th &&
            nextEvent.clientX < node.getBoundingClientRect().left + node.offsetWidth / 2 &&
            node.getBoundingClientRect().right > 0,
        )

        target = after ? after.dataset.col : null
        if (after) after.dataset.drop = 'before'
        else heads.at(-1).dataset.drop = 'after'
      }

      const stop = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', stop)
        if (!dragging) return

        window.addEventListener('click', (click) => click.stopPropagation(), {
          capture: true,
          once: true,
        })

        setTimeout(() => moveColumn(key, target === key ? null : target))
      }

      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', stop)
    })
  }

  function headCell(key) {
    const column = columns[key]
    const active = config.sort.key === key

    const th = h('th', {
      scope: 'col',
      'data-col': key,
      class: column.num ? 'num' : undefined,
      'aria-sort': column.sort
        ? active
          ? config.sort.dir === 'asc'
            ? 'ascending'
            : 'descending'
          : 'none'
        : undefined,
    })

    if (column.sort) {
      const button = h(
        'button.th-sort',
        { type: 'button', onclick: () => sortBy(key) },
        column.num && icon('arrow-down'),
        column.label,
        !column.num && icon('arrow-down'),
      )

      button.addEventListener('keydown', (event) => {
        if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return

        event.preventDefault()

        const list = visible()
        const at = list.indexOf(key)
        const to = event.key === 'ArrowLeft' ? list[at - 1] : list[at + 2]

        if (event.key === 'ArrowLeft' && at === 0) return

        moveColumn(key, to ?? null)
        head.querySelector(`[data-col="${key}"] .th-sort`)?.focus()
      })

      th.append(button)
    } else th.append(column.label)

    draggable(th, key)

    return th
  }

  function openRow(row, tr) {
    if (detail === 'sheet') return openSheet(row)

    const was = open

    open = was === row.id ? null : row.id

    const old = body.querySelector('.an-detail-row')

    if (old) {
      old.previousElementSibling?.setAttribute('aria-expanded', 'false')
      delete old.previousElementSibling?.dataset.state

      const panel = old.querySelector('.an-detail-clip')

      old.removeAttribute('class')

      void UI2.animate(panel, [{ height: `${panel.offsetHeight}px` }, { height: '0px' }], {
        duration: 220,
      }).then(() => old.remove())
    }

    if (open) {
      const line = detailRow(row)

      tr.setAttribute('aria-expanded', 'true')
      tr.dataset.state = 'selected'
      tr.after(line)

      const panel = line.querySelector('.an-detail-clip')

      void UI2.animate(
        panel,
        [
          { height: '0px', opacity: 0 },
          { height: `${panel.offsetHeight}px`, opacity: 1 },
        ],
        { duration: 300 },
      )
    }
  }

  const detailRow = (row) =>
    h(
      'tr.an-detail-row',
      h(
        'td',
        { colspan: String(visible().length) },
        h(
          'div.an-detail-clip',
          an.detail(row, all, (other) => goTo(other)),
        ),
      ),
    )

  // Opens the other request of a dictation, on its page.
  function goTo(row) {
    const at = sorted().findIndex((item) => item.id === row.id)

    if (at < 0) return UI2.toast('That request is hidden by the filters')

    page = Math.floor(at / config.size)
    open = row.id
    paint()
    body.querySelector(`[data-id="${row.id}"]`)?.focus({ preventScroll: false })
  }

  function openSheet(row) {
    const list = sorted()
    let at = list.findIndex((item) => item.id === row.id)
    const content = h('div')

    const buttons = [
      UI2.button({
        icon: 'chevron-up',
        variant: 'ghost',
        size: 'icon-sm',
        ariaLabel: 'Previous request',
        onClick: () => go(at - 1, -1),
      }),
      UI2.button({
        icon: 'chevron-down',
        variant: 'ghost',
        size: 'icon-sm',
        ariaLabel: 'Next request',
        onClick: () => go(at + 1, 1),
      }),
    ]

    const titleOf = (item) => `${an.kindName(item.kind)} #${item.id}`

    function mark() {
      for (const tr of body.children) {
        if (tr.dataset.id === String(list[at].id)) tr.dataset.state = 'selected'
        else delete tr.dataset.state
      }

      buttons[0].disabled = at <= 0
      buttons[1].disabled = at >= list.length - 1
    }

    function go(index, dir) {
      if (index < 0 || index >= list.length) return

      at = index
      page = Math.floor(at / config.size)
      paint()
      sheet.setTitle(titleOf(list[at]))
      void UI2.swap(content, an.detail(list[at], all, jump), dir * 0.5)
      mark()
    }

    const jump = (other) => {
      const index = list.findIndex((item) => item.id === other.id)

      if (index >= 0) go(index, 1)
      else UI2.toast('That request is hidden by the filters')
    }

    content.append(an.detail(row, all, jump))

    sheet = an.sheet({
      title: titleOf(row),
      head: h('span.an-sheet-nav', buttons),
      body: content,
      onClose: () => {
        for (const tr of body.children) delete tr.dataset.state
        body.querySelector(`[data-id="${list[at].id}"]`)?.focus({ preventScroll: true })
      },
    })

    sheet.el.addEventListener('keydown', (event) => {
      const dir = { ArrowDown: 1, ArrowUp: -1 }[event.key]

      if (!dir) return

      event.preventDefault()
      go(at + dir, dir)
    })

    mark()
  }

  function paint(animate) {
    page = Math.max(0, Math.min(page, last()))

    const list = sorted()
    const shown = list.slice(page * config.size, (page + 1) * config.size)
    const keys = visible()

    head.replaceChildren(h('tr', keys.map(headCell)))

    body.replaceChildren(
      ...shown.flatMap((row) => {
        const tr = h(
          'tr',
          {
            tabindex: '0',
            'data-interactive': '',
            'data-id': String(row.id),
            'data-state': open === row.id ? 'selected' : undefined,
            'aria-expanded': detail === 'inline' ? String(open === row.id) : undefined,
            'aria-haspopup': detail === 'sheet' ? 'dialog' : undefined,
          },
          keys.map((key) =>
            h(
              'td',
              { class: columns[key].num ? 'num' : undefined, 'data-col': key },
              columns[key].cell(row),
            ),
          ),
        )

        tr.addEventListener('click', () => openRow(row, tr))

        tr.addEventListener('keydown', (event) => {
          if (event.target !== tr) return

          const step = { ArrowDown: 'nextElementSibling', ArrowUp: 'previousElementSibling' }[
            event.key
          ]

          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openRow(row, tr)
          } else if (step) {
            event.preventDefault()

            let node = tr[step]

            while (node && !node.dataset.id) node = node[step]
            node?.focus()
          }
        })

        return open === row.id && detail === 'inline' ? [tr, detailRow(row)] : [tr]
      }),
    )

    if (animate) UI2.stagger(body.children, { step: 14, distance: 3 })

    total.textContent = fmt.int(rows.length)

    info.textContent = rows.length
      ? `${fmt.int(page * config.size + 1)} to ${fmt.int(Math.min(rows.length, (page + 1) * config.size))} of ${fmt.int(rows.length)}`
      : 'No requests'

    pages.textContent = `Page ${page + 1} of ${last() + 1}`
    first.disabled = back.disabled = page === 0
    next.disabled = end.disabled = page >= last()
    foot.dataset.single = String(rows.length <= 10)
  }

  el.update = (view) => {
    if (rows === view.rows) return

    rows = view.rows
    all = view.all
    page = 0
    open = null
    paint(true)
  }

  return el
}

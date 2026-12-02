// C, Master-detail: the list stays on the left, and the right side explains the open model. Opening one changes nothing.
const { h, icon, store } = UI2
const MD = UI2.md
const C = (MD.C = {})

const reads = [
  ['vision', 'images'],
  ['file-input', 'files'],
  ['audio-input', 'audio'],
  ['video-input', 'video'],
]

function costBox(role, model) {
  const current = MD.modelOf(role)
  const monthly = MD.monthly(role, model)
  const { minutes, tokensIn, tokensOut } = MD.month

  if (monthly === null)
    return h(
      'div.md-cost',
      h('div.md-cost-row', h('span', 'Price'), h('span.md-grow'), h('b', 'Not listed')),
    )

  const line = (label, amount, price, total) =>
    h(
      'div.md-cost-row.num',
      h('span', label),
      h('span.md-cost-math', amount, h('i', '×'), price),
      h('b', total),
    )

  const rows =
    role === 'stt'
      ? []
      : [
          line(
            'Input',
            `${UI2.fmt.compact(tokensIn)} tokens`,
            `${MD.perMillion(model.priceIn)} per 1M`,
            MD.money4((model.priceIn * tokensIn) / 1e6),
          ),
          line(
            'Output',
            `${UI2.fmt.compact(tokensOut)} tokens`,
            `${MD.perMillion(model.priceOut)} per 1M`,
            MD.money4((model.priceOut * tokensOut) / 1e6),
          ),
        ]

  const now = current && current.id !== model.id ? MD.monthly(role, current) : null
  const delta = now === null || now === undefined ? null : monthly - now

  const compare =
    delta !== null &&
    now > 0 &&
    h(
      'div.md-cost-row.num',
      h('span.truncate.muted', `Against ${current.name}, in use`),
      h('span.md-grow'),
      h(
        'b.md-delta',
        Math.abs(delta) < 0.00005
          ? 'Same'
          : delta > 0
            ? `${(monthly / now).toFixed(1)}× the cost`
            : `${Math.round((1 - monthly / now) * 100)}% less`,
      ),
    )

  const total = h('b.md-cost-total')

  UI2.countUp(total, monthly, {
    from: 0,
    duration: 500,
    format: (value) => (monthly === 0 ? 'Free' : MD.money4(value)),
  })

  return h(
    'div.md-cost',
    rows,
    h(
      'div.md-cost-row.md-cost-sum.num',
      h('span', 'Your last 30 days'),
      h(
        'span.md-cost-math',
        role === 'stt' && [
          `${minutes.toFixed(1)} min`,
          h('i', '×'),
          `${MD.perMinute(model)} per min`,
        ],
      ),
      total,
    ),
    compare,
  )
}

function facts(role, model) {
  const yours = MD.yours(model.id)
  const list = []

  if (model.released) list.push(['Released', UI2.fmt.dateYear(model.released)])
  if (model.context) list.push(['Context', `${MD.context(model.context)} tokens`])
  if (role === 'cleanup' && model.tags.length)
    list.push([
      'Reads',
      ['text', ...reads.filter(([tag]) => model.tags.includes(tag)).map(([, name]) => name)].join(
        ', ',
      ),
    ])
  if (role === 'stt' && model.pricePerMinute !== null)
    list.push(['Billed', model.priceIn !== null ? 'By token' : 'By audio time'])
  if (yours) list.push(['Your median', `${MD.seconds(yours.ms)} · ${yours.count} runs`])
  if (model.tags.includes('open-weights')) list.push(['Weights', 'Open'])

  return list.length
    ? h(
        'dl.md-facts',
        list.map(([label, value]) => h('div', h('dt', label), h('dd.num', value))),
      )
    : null
}

function detailHead(role, model, ctx) {
  const on = store.get(MD.roles[role].model) === model.id

  const use = on
    ? h('span.md-inuse', h('span.md-check', { 'data-on': '' }, icon('check')), 'In use')
    : UI2.button({
        label: 'Use this model',
        class: 'md-usemodel',
        onClick: () => MD.choose(role, model.id),
      })

  return h(
    'div.md-detail-head',
    MD.tile(model, 'lg'),
    h('div.md-who', h('span.md-line', h('b.md-hero-name.truncate', model.name)), MD.idLine(model)),
    use,
  )
}

function shell(role, el, ctx, life, sections) {
  const { model: field } = MD.roles[role]
  const source = MD.source(role, life)
  const filter = MD.filter(role, source, 'price')
  let opened = store.get(field) || null

  const about = h('div.md-about')

  const back = UI2.button({
    label: 'All models',
    icon: 'chevron-left',
    variant: 'ghost',
    size: 'sm',
    class: 'md-back',
    onClick: () => view('list'),
  })

  const detail = h('div.md-detail')

  const sort = UI2.button({
    icon: 'arrow-down-up',
    variant: 'outline',
    tooltip: 'Sort',
    ariaLabel: 'Sort',
  })

  sort.addEventListener('click', () =>
    UI2.menu(
      sort,
      () =>
        MD.sorts.map((item) => ({
          label: item.label,
          icon: item.icon,
          hint: filter.sort === item.value ? '✓' : '',
          onSelect: () => filter.set({ sort: item.value }),
        })),
      { align: 'end' },
    ),
  )

  const list = MD.modelList(role, source, filter, life, {
    look: 'rail',
    groups: true,
    opened: () => opened,
    preview: (id) => {
      open(id)
      view('detail')
    },
  })

  const count = h('div.md-rail-count', { 'aria-live': 'polite' })

  const scroll = h('div.md-rail-scroll', list.el)

  const rail = h(
    'div.md-rail',
    h(
      'div.md-rail-top',
      h('div.md-bar-row', MD.connection(role, ctx, life, { block: true }), MD.refresh(source)),
      h('div.md-bar-row', MD.search(filter, source, { label: 'Search' }), MD.labMenu(filter), sort),
      count,
    ),
    scroll,
  )

  const root = h('div.md-md', { 'data-view': 'detail' }, rail, detail)

  const paintCount = () => {
    const found = filter.matches().length
    const order = MD.sorts.find((item) => item.value === filter.sort).label.toLowerCase()

    count.replaceChildren(
      h(
        'span',
        source.status === 'loading'
          ? 'Loading'
          : source.status === 'error'
            ? 'No list'
            : `${found} model${found === 1 ? '' : 's'}`,
        source.status === 'ready' && !source.unknown
          ? `, ${filter.sort === 'lab' ? 'by lab' : filter.sort === 'name' ? 'by name' : `${order} first`}`
          : '',
      ),
      ...(filter.active()
        ? [
            UI2.button({
              label: 'Clear',
              variant: 'link',
              size: 'xs',
              onClick: () => filter.clear(),
            }),
          ]
        : []),
    )
  }

  filter.onChange(paintCount)
  paintCount()

  function view(next) {
    if (root.dataset.view === next) return

    root.dataset.view = next

    const pane = next === 'list' ? rail : detail

    if (getComputedStyle(back).display === 'none' && next === 'detail') return

    void UI2.animate(
      pane,
      [
        {
          opacity: 0,
          transform: `translateX(${next === 'list' ? -24 : 24}px)`,
          filter: 'blur(4px)',
        },
        { opacity: 1, transform: 'none', filter: 'none' },
      ],
      { duration: 340 },
    )

    if (next === 'list') list.mark()
  }

  let drawn = ''
  const listeners = []

  function paintAbout() {
    const model = MD.resolve(opened)
    const id = `${opened}|${store.get(field)}`

    if (id === drawn) return

    const moved = drawn && drawn.split('|')[0] !== String(opened)

    drawn = id

    const content = h(
      'div.md-about-in',
      model
        ? [
            detailHead(role, model, ctx),
            model.description && h('p.md-desc', model.description),
            costBox(role, model),
            facts(role, model),
          ]
        : h(
            'div.md-state',
            h('div.empty-media', icon(MD.roles[role].icon)),
            h(
              'div.empty-header',
              h('div.empty-title', 'No model chosen'),
              h(
                'div.empty-description',
                role === 'stt'
                  ? 'Open one from the list and use it to dictate.'
                  : 'OpenYap pastes the raw transcript until you use one.',
              ),
            ),
          ),
    )

    if (moved) void UI2.swap(about, content, 0)
    else about.replaceChildren(content)
    if (!moved && drawn) {
      const badge = content.querySelector('.md-inuse')

      if (badge)
        void UI2.animate(
          badge,
          [
            { scale: 0.8, opacity: 0 },
            { scale: 1, opacity: 1 },
          ],
          { duration: 420, easing: UI2.ease.soft },
        )
    }
  }

  function open(id) {
    if (opened === id) return

    opened = id
    paintAbout()
    list.mark()
    for (const fn of listeners) fn()
  }

  life.on(field, () => {
    opened = store.get(field)

    paintAbout()
    list.mark()
    for (const fn of listeners) fn()
  })

  life.on(`${MD.roles[role].key}`, () => {
    opened = store.get(field)
    paintAbout()
    list.mark()
  })

  paintAbout()

  detail.append(
    back,
    ...sections(
      about,
      () => opened,
      (fn) => listeners.push(fn),
    ),
  )

  el.append(root)
  MD.fill(root, ctx, life, 420)
  requestAnimationFrame(() => requestAnimationFrame(() => list.reveal(scroll)))
}

C.stt = (el, ctx, life) =>
  shell('stt', el, ctx, life, (about, opened, onOpen) => {
    const tryIt = MD.tryIt(ctx, life, { model: opened })

    onOpen(tryIt.paint)

    return [
      about,
      h('section.md-step', h('h3.md-step-title', 'Try it'), tryIt.stage, tryIt.again, tryIt.takes),
    ]
  })

C.cleanup = (el, ctx, life) =>
  shell('cleanup', el, ctx, life, (about, opened, onOpen) => {
    const prompt = MD.promptEditor(ctx, life)
    const bench = MD.bench(ctx, life, { model: opened, root: el })

    onOpen(bench.paint)

    const step = (n, title, aside, ...children) =>
      h(
        'section.md-step',
        { 'data-n': n },
        h(
          'div.md-step-head',
          h('span.md-step-n.num', String(n)),
          h('h3.md-step-title', title),
          aside,
        ),
        h('div.md-step-body', children),
      )

    return [
      step(1, 'Model', null, about),
      step(
        2,
        'Prompt',
        [prompt.status, h('span.md-grow'), prompt.count],
        prompt.field,
        h('div.md-foot', prompt.reset, h('span.md-grow'), prompt.discard, prompt.save),
      ),
      step(
        3,
        'Test',
        [h('span.md-grow'), bench.context],
        bench.input,
        h('div.md-foot', bench.dictate, h('span.md-grow'), bench.run),
        bench.samples,
        bench.output,
        bench.runs,
      ),
    ]
  })

C.keys = (el, ctx, life) => {
  const grid = h('div.md-cards')

  const addCard = h(
    'button.md-card-add.press',
    { type: 'button', 'data-key': 'add' },
    icon('plus'),
    h('span', 'Add key'),
  )

  let adding = false

  const toggle = (next) => {
    adding = next
    paint()
    if (next) grid.querySelector('[data-autofocus]')?.focus({ preventScroll: true })
    else grid.querySelector('.md-card-add')?.focus({ preventScroll: true })
  }

  addCard.addEventListener('click', () => toggle(true))

  let form = null

  const formCard = () => {
    form ||= h(
      'section.card.md-keycard.md-keycard-form',
      { 'data-key': 'add', 'aria-label': 'New key' },
      h(
        'div.card-content',
        MD.keyForm({
          onCancel: () => toggle(false),
          onDone: (key) => {
            form = null
            adding = false
            paint()
            MD.toast(`${key.name} added`, { type: 'success' })
          },
        }),
      ),
    )

    return form
  }

  const paint = () => {
    const keys = MD.keys()

    if (!adding) form = null

    const cards = keys.map((key) => {
      const name = MD.keyName(key)

      return h(
        'section.card.md-keycard',
        { 'data-key': key.ref, 'data-interactive': '', 'aria-label': key.name },
        h(
          'div.md-keycard-head',
          h('span.md-tile', UI2.logo(MD.providerLogo(key))),
          h(
            'div.md-who',
            name,
            h(
              'span.md-keycard-sub.truncate',
              key.provider === 'gateway'
                ? 'Vercel AI Gateway'
                : key.baseUrl.replace(/^https?:\/\//, ''),
            ),
          ),
          MD.keyMenu(key, () => name),
        ),
        h(
          'div.md-keycard-secret.mono',
          h('span', '••••'),
          h('span', '••••'),
          h('b', key.lastFour),
          h('span.md-grow'),
          h('span.md-added', `Added ${UI2.fmt.date(key.createdAt.slice(0, 10))}`),
        ),
        h(
          'div.md-keycard-foot',
          MD.usedBy(key).length > 0 && [MD.keyUses(key, ctx), h('span.md-grow')],
          UI2.tooltip(
            h(
              'span.md-when',
              MD.usedBy(key).length
                ? MD.rel(key.lastUsed)
                : key.lastUsed
                  ? `Last used ${MD.rel(key.lastUsed).replace(/^[TY]/, (c) => c.toLowerCase())}`
                  : 'Never used',
            ),
            () => MD.keyDates(key).join(' · '),
          ),
        ),
      )
    })

    UI2.flip(grid, () => grid.replaceChildren(...cards, adding ? formCard() : addCard))
  }

  el.append(grid)
  paint()
  life.on('keys, sttKey, cleanupKey, mdState', paint)
}

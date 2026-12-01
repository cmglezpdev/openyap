// A, List first: what is in use on top, then a table of every model.
const { h, icon, store } = UI2
const MD = UI2.md
const A = (MD.A = {})

function hero(role, ctx, life, source) {
  const { model: field } = MD.roles[role]
  const main = h('div.md-hero-main')

  const node = h(
    'section.card.md-hero',
    { 'aria-label': 'In use' },
    main,
    h('div.card-footer', MD.connection(role, ctx, life), h('span.md-grow'), MD.refresh(source)),
  )

  let shown

  const paint = () => {
    const id = store.get(field)

    if (shown === id) return

    const first = shown === undefined

    shown = id

    const model = MD.resolve(id)
    const month = MD.monthText(role, model)

    const content = [
      model
        ? MD.tile(model, 'lg')
        : h('span.md-tile', { 'data-size': 'lg', 'data-empty': '' }, icon(MD.roles[role].icon)),
      h(
        'div.md-who',
        h('span.md-line', h('b.md-hero-name.truncate', model ? model.name : 'No model chosen')),
        model
          ? MD.idLine(model)
          : h(
              'span.muted',
              role === 'stt'
                ? 'Choose one below to dictate.'
                : 'OpenYap pastes the raw transcript until you choose one.',
            ),
      ),
      model &&
        h('div.md-hero-price.num', h('b', MD.priceLine(role, model)), month && h('span', month)),
    ].filter(Boolean)

    main.replaceChildren(...content)
    if (first) return

    void UI2.animate(
      content[0],
      [
        { scale: 0.7, opacity: 0 },
        { scale: 1, opacity: 1 },
      ],
      { duration: 420, easing: UI2.ease.soft },
    )

    for (const [index, part] of content.slice(1).entries())
      void UI2.animate(
        part,
        [
          { opacity: 0, transform: 'translateY(8px)', filter: 'blur(3px)' },
          { opacity: 1, transform: 'none', filter: 'none' },
        ],
        { duration: 360, delay: 40 * index, fill: 'backwards' },
      )
  }

  paint()
  life.on(field, paint)

  return node
}

function listPanel(role, ctx, life, source) {
  const filter = MD.filter(role, source, role === 'stt' ? 'price' : 'lab')
  const list = MD.modelList(role, source, filter, life, { look: 'table', columns: true })

  const bar = h(
    'div.md-bar',
    h('div.md-bar-row', MD.search(filter, source), MD.sortSelect(filter)),
    MD.labChips(filter, source),
  )

  const stick = h('div.md-stick', bar)

  const onScroll = () => {
    const pinned =
      stick.getBoundingClientRect().top <= ctx.scroller.getBoundingClientRect().top + 1 &&
      ctx.scroller.scrollTop > 8

    stick.toggleAttribute('data-pinned', pinned)
  }

  ctx.scroller.addEventListener('scroll', onScroll, { passive: true })
  life.add(() => ctx.scroller.removeEventListener('scroll', onScroll))

  return h('div.md-panel', stick, list.el)
}

A.stt = (el, ctx, life) => {
  const source = MD.source('stt', life)

  el.append(hero('stt', ctx, life, source), listPanel('stt', ctx, life, source))
}

let tab = 'model'

A.cleanup = (el, ctx, life) => {
  const source = MD.source('cleanup', life)
  const host = h('div.md-tabhost')
  const prompt = MD.promptEditor(ctx, life)
  const bench = MD.bench(ctx, life, { model: () => store.get('cleanupModel'), root: el })

  const panels = {
    model: listPanel('cleanup', ctx, life, source),
    prompt: h(
      'div.md-a-prompt',
      h(
        'section.md-section',
        h('div.md-section-head', h('h3', 'Prompt'), prompt.status, h('span.md-grow'), prompt.count),
        prompt.field,
        h('div.md-foot', prompt.reset, h('span.md-grow'), prompt.discard, prompt.save),
      ),
      h(
        'section.md-section',
        h('div.md-section-head', h('h3', 'Test'), h('span.md-grow'), bench.context),
        bench.samples,
        h(
          'div.md-duo',
          h(
            'div.md-duo-in',
            bench.input,
            h('div.md-foot', bench.dictate, h('span.md-grow'), bench.run),
          ),
          bench.output,
        ),
        bench.runs,
      ),
    ),
  }

  const tabs = UI2.tabs({
    label: 'Cleanup',
    look: 'segmented',
    value: tab,
    items: [
      { value: 'model', label: 'Model', icon: 'boxes' },
      { value: 'prompt', label: 'Prompt and test', icon: 'flask-conical' },
    ],
    onChange: (value, dir) => {
      tab = value
      void UI2.swap(host, panels[value], dir)
    },
  })

  host.append(panels[tab])
  el.append(hero('cleanup', ctx, life, source), h('div.md-tabsrow', tabs), host)
}

A.keys = (el, ctx, life) => {
  const slot = h('div.md-addslot', { hidden: true })
  const list = h('div.items.md-keys')
  const host = h('div')

  const close = () => void UI2.collapse(slot, false)

  const open = () => {
    if (!slot.hidden) return close()

    slot.replaceChildren(
      h(
        'section.card.md-addcard',
        { 'aria-label': 'New key' },
        h(
          'div.card-content',
          MD.keyForm({
            wide: true,
            onCancel: close,
            onDone: (key) => {
              close()
              MD.toast(`${key.name} added`, { type: 'success' })
            },
          }),
        ),
      ),
    )

    void UI2.collapse(slot, true)
    slot.querySelector('[data-autofocus]').focus({ preventScroll: true })
  }

  ctx.setActions(UI2.button({ label: 'Add key', icon: 'plus', onClick: open }))

  const paint = () => {
    const keys = MD.keys()

    const rows = keys.map((key) => {
      const name = MD.keyName(key)

      return h(
        'div.item.md-key',
        { 'data-key': key.ref },
        h('div.item-media', UI2.logo(MD.providerLogo(key))),
        h(
          'div.item-content',
          h('div.item-title', name),
          h(
            'div.item-description.md-dots',
            h('span.mono', MD.mask(key)),
            h('span.truncate', MD.providerLine(key)),
            h('span.md-added', `Added ${UI2.fmt.dateYear(key.createdAt.slice(0, 10))}`),
          ),
        ),
        h(
          'div.md-key-use',
          MD.keyUses(key, ctx),
          h('span.md-when', key.lastUsed ? MD.rel(key.lastUsed) : 'Never used'),
        ),
        h(
          'div.item-actions',
          MD.keyMenu(key, () => name),
        ),
      )
    })

    if (keys.length) {
      UI2.flip(list, () => list.replaceChildren(...rows))
      if (!list.isConnected) host.replaceChildren(list)
    } else host.replaceChildren(MD.keysEmpty(open))
  }

  el.append(slot, host)
  paint()
  life.on('keys, sttKey, cleanupKey, mdState', paint)
}

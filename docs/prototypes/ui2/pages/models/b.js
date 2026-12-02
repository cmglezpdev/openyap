// B, Workbench: one bar for the model, and the rest of the page is for trying things.
const { h, icon, store } = UI2
const MD = UI2.md
const B = (MD.B = {})

// The model bar. Its list opens in place and closes after a choice.
const opened = { stt: true, cleanup: false }

function modelBar(role, ctx, life) {
  const { model: field } = MD.roles[role]
  const source = MD.source(role, life)
  const filter = MD.filter(role, source, 'price')
  const list = MD.modelList(role, source, filter, life, { look: 'cards' })
  const scroll = h('div.md-picker-scroll', list.el)
  const who = h('div.md-bar-who')

  const change = UI2.button({
    label: 'Change',
    iconEnd: 'chevron-down',
    variant: 'outline',
    class: 'md-change',
    onClick: () => toggle(),
  })

  const fold = h(
    'div.md-fold.md-picker',
    { hidden: true, id: `md-picker-${role}` },
    h(
      'div.md-picker-in',
      h(
        'div.md-bar-row',
        MD.search(filter, source),
        MD.sortSelect(filter, { values: ['price', 'new', 'lab', 'name'] }),
        MD.refresh(source),
      ),
      MD.labChips(filter, source),
      scroll,
    ),
  )

  const node = h(
    'section.card.md-modelbar',
    { 'aria-label': 'Model in use' },
    h('div.md-bar-main', who, MD.connection(role, ctx, life), change),
    fold,
  )

  let shown
  let open = opened[role]
  let wait = 0

  const label = () => {
    node.toggleAttribute('data-open', open)
    change.setAttribute('aria-expanded', String(open))
    change.firstChild.textContent = open ? 'Close' : 'Change'
  }

  fold.hidden = !open
  label()
  change.setAttribute('aria-controls', fold.id)

  function toggle(next = !open) {
    open = next
    opened[role] = open
    label()
    void UI2.collapse(fold, open, { duration: 380 })
    if (open) {
      list.mark()
      list.reveal(scroll)
      fold.querySelector('input').focus({ preventScroll: true })
    } else filter.clear()
  }

  node.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open && !event.defaultPrevented) {
      toggle(false)
      change.focus()
    }
  })

  const paint = () => {
    const id = store.get(field)

    if (shown === id) return

    const first = shown === undefined

    shown = id

    const model = MD.resolve(id)

    const parts = [
      model ? MD.tile(model) : h('span.md-tile', { 'data-empty': '' }, icon(MD.roles[role].icon)),
      h(
        'div.md-who',
        h(
          'span.md-line.md-bar-title',
          h('b.truncate', model ? model.name : 'No model chosen'),
          model && h('span.md-bar-price.num', MD.priceLine(role, model)),
        ),
        h(
          'span.md-line.md-bar-sub',
          model
            ? h('span.md-id.mono.truncate', model.id)
            : h(
                'span.muted.truncate',
                role === 'stt' ? 'Choose one to dictate' : 'The raw transcript is pasted',
              ),
          model && UI2.copyButton(model.id, { label: `Copy ${model.id}`, size: 'icon-2xs' }),
        ),
      ),
    ]

    who.replaceChildren(...parts)

    if (!first) {
      void UI2.animate(
        parts[0],
        [
          { scale: 0.7, opacity: 0 },
          { scale: 1, opacity: 1 },
        ],
        { duration: 420, easing: UI2.ease.soft },
      )

      void UI2.animate(
        parts[1],
        [
          { opacity: 0, transform: 'translateY(8px)', filter: 'blur(3px)' },
          { opacity: 1, transform: 'none', filter: 'none' },
        ],
        { duration: 360 },
      )

      clearTimeout(wait)
      if (open && id && role === 'cleanup') wait = setTimeout(() => toggle(false), 420)
    }
  }

  life.add(() => clearTimeout(wait))
  paint()
  life.on(field, paint)

  return node
}

B.stt = (el, ctx, life) => {
  const tryIt = MD.tryIt(ctx, life, { model: () => store.get('sttModel') })

  el.append(
    modelBar('stt', ctx, life),
    h('section.md-try', { 'aria-label': 'Try it' }, tryIt.stage, tryIt.again, tryIt.takes),
  )
}

B.cleanup = (el, ctx, life) => {
  const prompt = MD.promptEditor(ctx, life, { className: 'md-bare' })
  const bench = MD.bench(ctx, life, { model: () => store.get('cleanupModel'), root: el })

  prompt.reset.lastChild.textContent = 'Reset to default'

  const split = h(
    'div.md-split',
    h(
      'section.md-pane',
      { 'aria-label': 'Prompt' },
      h('div.md-pane-head', h('h3', 'Prompt'), prompt.status, h('span.md-grow'), prompt.count),
      prompt.field,
      h('div.md-pane-foot', prompt.reset, h('span.md-grow'), prompt.discard, prompt.save),
    ),
    h(
      'section.md-pane',
      { 'aria-label': 'Test' },
      h('div.md-pane-head', h('h3', 'Test'), h('span.md-grow'), bench.context),
      h(
        'div.md-pane-scroll',
        h(
          'div.md-inputbox',
          bench.input,
          h('div.md-foot', bench.dictate, h('span.md-grow'), bench.run),
        ),
        bench.samples,
        bench.output,
        bench.runs,
      ),
    ),
  )

  el.append(modelBar('cleanup', ctx, life), split)
  MD.fill(split, ctx, life, 400)
}

B.keys = (el, ctx, life) => {
  const host = h('div')
  const body = h('tbody')
  let kind = 'gateway'

  const table = h(
    'div.table-wrap',
    h(
      'table.table.md-keytable',
      h(
        'thead',
        h(
          'tr',
          h('th', 'Name'),
          h('th', 'Key'),
          h('th', { 'data-col': 'use' }, 'Used for'),
          h('th', { 'data-col': 'added' }, 'Added'),
          h('th', { 'data-col': 'used' }, 'Last used'),
          h('th', h('span.sr-only', 'Actions')),
        ),
      ),
      body,
    ),
  )

  /* the line that adds a key */

  const name = UI2.input({
    label: 'Name',
    placeholder: 'Name the key',
    onEnter: () => add(),
    attrs: { maxlength: 60 },
  })

  const secret = UI2.input({
    label: 'API key',
    type: 'password',
    placeholder: 'Paste the key',
    onEnter: () => add(),
  })

  const url = UI2.input({
    label: 'Base URL',
    placeholder: 'https://api.groq.com/openai/v1',
    onEnter: () => add(),
  })

  const urlBox = h('div.md-fold.md-add-url', { hidden: true }, url)
  const error = h('p.field-error', { role: 'alert', hidden: true })

  const provider = UI2.select({
    label: 'Provider',
    value: kind,
    class: 'md-add-provider',
    popoverWidth: 240,
    options: [
      { value: 'gateway', label: 'Vercel AI Gateway', logo: 'vercel' },
      { value: 'openai-compatible', label: 'OpenAI-compatible', logo: 'generic' },
    ],
    onChange: (value) => {
      kind = value
      void UI2.collapse(urlBox, kind !== 'gateway')
      if (kind !== 'gateway') url.focus({ preventScroll: true })
    },
  })

  const line = h(
    'form.md-addline',
    {
      novalidate: true,
      'aria-label': 'Add a key',
      onsubmit: (event) => {
        event.preventDefault()
        add()
      },
    },
    h(
      'div.md-addline-row',
      name,
      provider,
      secret,
      UI2.button({ label: 'Add key', attrs: { type: 'submit' } }),
    ),
    urlBox,
    error,
  )

  function add() {
    const taken = MD.keys().some(
      (key) => key.name.toLowerCase() === name.value.trim().toLowerCase(),
    )

    const problem = [
      [name, !name.value.trim() ? 'Enter a name' : taken ? 'Another key has this name' : ''],
      [url, kind === 'gateway' ? '' : MD.urlError(url.value)],
      [secret, secret.value.trim().length < 5 ? 'The key needs at least 5 characters' : ''],
    ].find(([, text]) => text)

    for (const field of [name, url, secret]) field.removeAttribute('aria-invalid')
    error.hidden = !problem

    if (problem) {
      error.textContent = problem[1]
      problem[0].setAttribute('aria-invalid', 'true')

      return problem[0].focus()
    }

    const key = MD.addKey({
      name: name.value,
      provider: kind,
      baseUrl: url.value,
      secret: secret.value,
    })

    for (const field of [name, url, secret]) field.value = ''
    MD.toast(`${key.name} added`, { type: 'success' })

    void UI2.animate(
      body.querySelector(`[data-key="${CSS.escape(key.ref)}"]`),
      [{ backgroundColor: 'var(--selected)' }, { backgroundColor: 'transparent' }],
      { duration: 1200 },
    )
  }

  for (const field of [name, url, secret])
    field.addEventListener('input', () => {
      field.removeAttribute('aria-invalid')
      error.hidden = true
    })

  const paint = () => {
    const keys = MD.keys()

    const rows = keys.map((key) => {
      const label = MD.keyName(key)

      return h(
        'tr',
        { 'data-key': key.ref },
        h(
          'td',
          h(
            'span.md-tkey',
            UI2.logo(MD.providerLogo(key)),
            h('span.md-tname', label, h('small.truncate', MD.providerLine(key))),
          ),
        ),
        h('td', h('span.mono.muted', MD.mask(key))),
        h('td', { 'data-col': 'use' }, MD.keyUses(key, ctx, { empty: '—' })),
        h('td.muted', { 'data-col': 'added' }, UI2.fmt.dateYear(key.createdAt.slice(0, 10))),
        h('td.muted', { 'data-col': 'used' }, MD.rel(key.lastUsed)),
        h(
          'td',
          MD.keyMenu(key, () => label),
        ),
      )
    })

    if (keys.length) {
      UI2.flip(body, () => body.replaceChildren(...rows))
      if (!table.isConnected) host.replaceChildren(table)
    } else
      host.replaceChildren(
        UI2.empty({
          icon: 'key-round',
          title: 'No API keys yet',
          description: 'One key from Vercel AI Gateway is enough for speech to text and cleanup.',
        }),
      )
  }

  el.append(line, host)
  paint()
  life.on('keys, sttKey, cleanupKey, mdState', paint)
}

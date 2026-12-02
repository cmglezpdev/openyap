// Parts used by more than one variant: connection control, key form, model list, filters, details.
const { h, icon, store } = UI2
const MD = UI2.md

MD.tile = (model, size) =>
  h('span.md-tile', { 'data-size': size }, UI2.logo(model ? model.logo : 'generic'))

/* ---------- key form ---------- */

// Creates a key, or replaces the secret of one. keyForm({ onDone(key), onCancel, provider })
MD.keyForm = ({ onDone, onCancel, provider = 'gateway', autofocus = true, wide = false }) => {
  let kind = provider

  const name = UI2.input({
    label: 'Name',
    placeholder: 'Personal gateway',
    attrs: { 'data-autofocus': autofocus || undefined, maxlength: 60 },
  })

  const url = UI2.input({
    label: 'Base URL',
    placeholder: 'https://api.groq.com/openai/v1',
    attrs: { inputmode: 'url' },
  })

  const secret = UI2.input({ label: 'API key', type: 'password', placeholder: 'Paste the key' })

  const field = (label, input, control = input) => {
    const error = h('span.field-error', { role: 'alert', hidden: true })
    const node = h('div.field.md-field', h('span.label', label), control, error)

    node.check = (text) => {
      error.textContent = text
      error.hidden = !text
      if (text) input.input.setAttribute('aria-invalid', 'true')
      else input.input.removeAttribute('aria-invalid')
    }

    input.input.addEventListener('input', () => node.check(''))

    return node
  }

  const nameField = field('Name', name)
  const urlField = field('Base URL', url)
  const secretField = field('API key', secret)
  const urlBox = h('div.md-fold', { hidden: kind === 'gateway' }, urlField)

  const providers = UI2.toggleGroup({
    label: 'Provider',
    variant: 'outline',
    value: kind,
    class: 'md-providers',
    items: [
      { value: 'gateway', label: 'Vercel AI Gateway', icon: UI2.logo('vercel') },
      { value: 'openai-compatible', label: 'OpenAI-compatible', icon: UI2.logo('generic') },
    ],
    onChange: (value) => {
      kind = value
      void UI2.collapse(urlBox, kind !== 'gateway')
    },
  })

  function submit() {
    const taken = MD.keys().some(
      (key) => key.name.toLowerCase() === name.input.value.trim().toLowerCase(),
    )

    const problems = [
      [
        nameField,
        !name.input.value.trim() ? 'Enter a name' : taken ? 'Another key has this name' : '',
      ],
      [urlField, kind === 'gateway' ? '' : MD.urlError(url.input.value)],
      [secretField, secret.input.value.trim().length < 5 ? 'Enter at least 5 characters' : ''],
    ]

    for (const [node, text] of problems) node.check(text)

    const first = problems.find(([, text]) => text)

    if (first) return first[0].querySelector('input').focus()

    onDone(
      MD.addKey({
        name: name.input.value,
        provider: kind,
        baseUrl: url.input.value,
        secret: secret.input.value,
      }),
    )
  }

  const form = h(
    'form.md-keyform',
    {
      'data-wide': wide || undefined,
      novalidate: true,
      onsubmit: (event) => {
        event.preventDefault()
        submit()
      },
    },
    h('div.field.md-field', h('span.label', 'Provider'), providers),
    nameField,
    urlBox,
    secretField,
    h(
      'div.md-form-foot',
      h('span.md-hint', icon('shield-check'), 'Stored in the macOS Keychain'),
      onCancel &&
        UI2.button({ label: 'Cancel', variant: 'ghost', size: 'sm', onClick: () => onCancel() }),
      UI2.button({ label: 'Add key', size: 'sm', attrs: { type: 'submit' } }),
    ),
  )

  return form
}

/* ---------- connection: which named key a role uses ---------- */

const optionKeys = (list) => {
  list.addEventListener('keydown', (event) => {
    const nodes = [...list.querySelectorAll('button.option')]
    const at = nodes.indexOf(document.activeElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: nodes.length - 1 }[event.key]

    if (to === undefined) return

    event.preventDefault()
    nodes[(to + nodes.length) % nodes.length].focus()
  })
}

MD.openKeys = (anchor, role, ctx, startWithForm) => {
  let handle = null

  const pick = (key) => {
    handle.close('select')
    MD.useKey(role, key.ref)
  }

  const form = () =>
    h(
      'div.md-conn-form',
      h(
        'div.md-conn-title',
        MD.keys().length > 0 &&
          UI2.button({
            icon: 'arrow-left',
            variant: 'ghost',
            size: 'icon-xs',
            ariaLabel: 'Back to the keys',
            onClick: () => UI2.swap(host, list(), -1),
          }),
        h('b', 'New API key'),
      ),
      MD.keyForm({
        onDone: (key) => {
          handle.close('select')
          MD.useKey(role, key.ref, true)
          MD.toast(`${MD.roles[role].name} uses ${key.name}`, { type: 'success' })
        },
      }),
    )

  const list = () => {
    const current = MD.keyOf(role)

    const node = h(
      'div.md-conn-list',
      { role: 'listbox', 'aria-label': `Key for ${MD.roles[role].name}` },
      MD.keys().map((key) =>
        h(
          'button.option',
          {
            type: 'button',
            role: 'option',
            'aria-selected': String(key.ref === current?.ref),
            onclick: () => pick(key),
          },
          UI2.logo(MD.providerLogo(key)),
          h(
            'span.option-body',
            h('span.truncate', { style: { display: 'block' } }, key.name),
            h('span.option-description.truncate', MD.providerLine(key)),
          ),
          h('span.option-hint.mono', MD.mask(key)),
          icon('check', { class: 'option-check' }),
        ),
      ),
      h('div.menu-separator'),
      h(
        'button.option',
        {
          type: 'button',
          onclick: () => {
            void UI2.swap(host, form(), 1)
            host.querySelector('[data-autofocus]')?.focus({ preventScroll: true })
          },
        },
        icon('plus'),
        h('span.option-body', 'Add key…'),
      ),
      h(
        'button.option',
        {
          type: 'button',
          onclick: () => {
            handle.close('navigate')
            ctx.navigate('keys')
          },
        },
        icon('key-round'),
        h('span.option-body', 'Manage keys'),
      ),
    )

    optionKeys(node)

    return node
  }

  const host = h('div.md-conn-host', startWithForm || !MD.keys().length ? form() : list())

  handle = UI2.popover(anchor, host, {
    align: 'start',
    width: 336,
    pad: false,
    class: 'md-pop',
    label: 'API key',
  })

  if (handle && anchor.matches(':focus-visible'))
    (host.querySelector('[aria-selected="true"]') || host.querySelector('.option'))?.focus()

  return handle
}

// The compact control: provider logo, key name, last four.
MD.connection = (role, ctx, life, { block } = {}) => {
  const node = h('button.select.md-conn', {
    type: 'button',
    'aria-haspopup': 'dialog',
    'data-block': block || undefined,
  })

  node.addEventListener('click', () => MD.openKeys(node, role, ctx))

  let shown = ''

  const paint = () => {
    const key = MD.keyOf(role)
    const id = `${key?.ref}${key?.name}${key?.lastFour}`

    if (shown === id) return

    const first = !shown

    shown = id
    node.setAttribute('aria-label', key ? `Key: ${key.name}, ${MD.providerLine(key)}` : 'Add a key')
    if (key) delete node.dataset.missing
    else node.dataset.missing = ''

    const value = h(
      'span.select-value',
      key ? UI2.logo(MD.providerLogo(key)) : icon('key-round'),
      h('span.truncate', key ? key.name : MD.keys().length ? 'Choose a key' : 'Add a key to start'),
      key && h('span.mono.md-last', MD.mask(key)),
    )

    node.replaceChildren(
      value,
      icon(key || MD.keys().length ? 'chevrons-up-down' : 'plus', { class: 'select-chevron' }),
    )

    if (!first)
      void UI2.animate(
        value,
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 260 },
      )
  }

  paint()
  life.on(`${MD.roles[role].key}, keys, mdState`, paint)

  return node
}

/* ---------- filters ---------- */

MD.search = (filter, source, { label = 'Search models' } = {}) => {
  const clear = UI2.button({
    icon: 'x',
    variant: 'ghost',
    size: 'icon-2xs',
    ariaLabel: 'Clear search',
    onClick: () => {
      node.input.value = ''
      filter.set({ q: '' })
    },
  })

  const node = UI2.input({
    icon: 'search',
    label,
    placeholder: label,
    end: clear,
    onInput: (q) => filter.set({ q }),
  })

  node.classList.add('md-search')

  node.input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && node.input.value) {
      event.stopPropagation()
      clear.click()
    }
    if (event.key === 'ArrowDown') {
      const first = node.closest('.md-root')?.querySelector('.md-pick:not(:disabled)')

      if (first) {
        event.preventDefault()
        first.focus()
      }
    }
  })

  const paint = () => {
    if (node.input.value !== filter.q) node.input.value = filter.q

    clear.style.visibility = filter.q ? '' : 'hidden'
    node.input.placeholder = source.unknown ? 'Search or type a model id' : label
  }

  filter.onChange(paint)
  paint()

  return node
}

MD.sortSelect = (filter, { values = ['lab', 'price', 'new', 'name'] } = {}) => {
  const node = UI2.select({
    label: 'Sort by',
    value: filter.sort,
    class: 'md-sort',
    align: 'end',
    popoverWidth: 170,
    options: MD.sorts.filter((item) => values.includes(item.value)),
    onChange: (sort) => filter.set({ sort }),
  })

  filter.onChange(() => node.set(filter.sort))

  return node
}

// One chip per lab. Names show when there is room.
MD.labChips = (filter, source) => {
  const node = h('div.md-labs', { role: 'group', 'aria-label': 'Labs' })
  const wrap = h('div.md-labs-wrap', node)
  let drawn = ''

  const paint = () => {
    const labs = source.status === 'ready' ? filter.labList() : []
    const id = labs.map((lab) => lab.id).join()

    if (id !== drawn) {
      drawn = id
      node.dataset.few = String(labs.length <= 9)
      node.style.setProperty('--n', labs.length)

      node.replaceChildren(
        ...labs.map((lab) => {
          const chip = h(
            'button.md-lab.press',
            {
              type: 'button',
              'data-lab': lab.id,
              'aria-label': `${lab.name}, ${lab.count}`,
              onclick: () => filter.toggle(lab.id),
            },
            UI2.logo(lab.logo),
            h('span', lab.name),
          )

          return UI2.tooltip(chip, () => `${lab.name} · ${lab.count}`, { delay: 120 })
        }),
      )
    }

    wrap.hidden = labs.length < 2
    for (const chip of node.children)
      chip.setAttribute('aria-pressed', String(filter.labs.has(chip.dataset.lab)))
  }

  filter.onChange(paint)
  paint()

  return wrap
}

// A button that opens the labs as a list, for a narrow column.
MD.labMenu = (filter) => {
  const dot = h('span.md-dot', { hidden: true })

  const node = UI2.button({
    icon: 'list-filter',
    variant: 'outline',
    tooltip: 'Filter by lab',
    ariaLabel: 'Filter by lab',
  })

  node.classList.add('md-labbtn')
  node.append(dot)

  node.addEventListener('click', () => {
    const read = () =>
      filter.labList().map((lab) => ({
        value: lab.id,
        label: lab.name,
        logo: lab.logo,
        hint: String(lab.count),
        selected: filter.labs.has(lab.id),
      }))

    const list = UI2.command({
      items: read(),
      multiple: true,
      placeholder: 'Search labs',
      onSelect: (item) => {
        filter.toggle(item.value)
        list.setItems(read())
      },
    })

    UI2.popover(node, list.el, { pad: false, width: 230, align: 'start', label: 'Labs' })
  })

  const paint = () => {
    dot.hidden = !filter.labs.size

    node.setAttribute(
      'aria-label',
      filter.labs.size ? `Filter by lab, ${filter.labs.size} on` : 'Filter by lab',
    )
  }

  filter.onChange(paint)
  paint()

  return node
}

/* ---------- model list ---------- */

const tagNode = (tag, small) => {
  const node = UI2.badge(tag.label, { variant: 'secondary', icon: tag.icon, class: 'md-tag' })

  if (small) node.dataset.small = ''

  return UI2.tooltip(node, tag.tip)
}

// look: table (one line per model with columns), cards (grid), rail (narrow column).
// preview: the row only opens, and a hover button uses the model. selected() is the marked id.
MD.modelList = (
  role,
  source,
  filter,
  life,
  { look, columns = false, preview, opened, groups = look === 'table' },
) => {
  const field = MD.roles[role].model
  const rows = new Map()
  const heads = new Map()

  const list = h('div.md-list', {
    'data-look': look,
    role: 'radiogroup',
    'aria-label': `${MD.roles[role].name} models`,
  })

  const box = h('div.md-listbox', { 'data-look': look, 'data-role': role })
  const foot = h('div.md-listfoot')
  const marked = () => (opened ? opened() : store.get(field))

  const move = UI2.glide(list, () =>
    [...list.querySelectorAll('.md-row')].find((row) => row.dataset.id === marked()),
  )

  let liveOpen = false
  let tags = new Map()
  let status = ''

  list.querySelector('.glide').classList.add('md-glide')

  /* rows */

  function priceCells(model) {
    if (look === 'rail')
      return h(
        'span.md-price.num',
        role === 'stt'
          ? MD.perMinute(model) || ''
          : model.priceIn === null
            ? ''
            : model.priceIn + model.priceOut === 0
              ? 'Free'
              : `${MD.perMillion(model.priceIn)} / ${MD.perMillion(model.priceOut).slice(1)}`,
      )
    if (look === 'cards')
      return h(
        'span.md-price.num',
        role === 'stt'
          ? [MD.perMinute(model) || 'No price', model.pricePerMinute !== null && h('small', '/min')]
          : MD.priceLine(role, model).replace(' per 1M', ''),
      )

    const cell = (name, value, title) => {
      const node = h(
        'span.md-cell.num',
        { 'data-col': name, 'data-none': value === null || undefined },
        value ?? '—',
      )

      return title ? UI2.tooltip(node, title) : node
    }

    if (source.unknown) return []

    const monthly = MD.money4(MD.monthly(role, model))

    if (role === 'stt')
      return [
        cell('released', MD.releasedShort(model.released)),
        cell('month', monthly),
        cell(
          'min',
          MD.perMinute(model),
          model.estimated ? 'Estimated. The provider bills this model by token.' : null,
        ),
      ]

    return [
      cell('context', MD.context(model.context)),
      cell('released', MD.releasedShort(model.released)),
      cell('month', monthly),
      cell('in', MD.perMillion(model.priceIn)),
      cell('out', MD.perMillion(model.priceOut)),
    ]
  }

  function rowNode(model, live) {
    const yours = MD.yours(model.id)

    const pick = h('button.md-pick', {
      type: 'button',
      role: 'radio',
      disabled: live,
      'aria-label': `${model.name}, ${model.labName}, ${MD.priceLine(role, model)}`,
      onclick: () => (preview ? preview(model.id) : MD.choose(role, model.id)),
    })

    if (preview) pick.addEventListener('dblclick', () => MD.choose(role, model.id))

    const copy =
      look === 'rail'
        ? null
        : UI2.copyButton(model.id, { label: `Copy ${model.id}`, size: 'icon-2xs' })

    const own = tags.get(model.id) || []

    const badges = h(
      'span.md-badges',
      live && UI2.badge('Live only', { variant: 'outline' }),
      own.map((tag) => tagNode(tag, look !== 'table')),
      look === 'table' && yours && !live && !own.some((tag) => tag.icon === 'zap')
        ? UI2.tooltip(
            h('span.md-used', icon('history'), MD.seconds(yours.ms)),
            `Your median over ${yours.count} requests`,
          )
        : null,
    )

    const same = model.name === model.id
    const name = h('span.md-name.truncate', { class: same ? 'mono' : '' })
    const id = h('span.md-id.mono.truncate')

    const node = h(
      'div.md-row',
      {
        'data-id': model.id,
        'data-key': model.id,
        'data-live': live || undefined,
        'data-plain': source.unknown || undefined,
      },
      pick,
      MD.tile(model),
      h(
        'span.md-who',
        h('span.md-line', name, look !== 'cards' && badges, same && copy),
        look === 'rail' || same ? null : h('span.md-line', id, copy),
      ),
      look === 'cards' ? h('span.md-cardfoot', priceCells(model), badges) : priceCells(model),
      look === 'rail' &&
        preview &&
        !live &&
        UI2.button({
          label: 'Use',
          size: 'xs',
          variant: 'secondary',
          class: 'md-use',
          ariaLabel: `Use ${model.name}`,
          onClick: () => MD.choose(role, model.id),
        }),
      h('span.md-check', icon('check')),
    )

    node.name = name
    node.idNode = id
    node.model = model
    node.pick = pick

    return node
  }

  function getRow(model, live) {
    if (!rows.has(model.id)) rows.set(model.id, rowNode(model, live))

    const row = rows.get(model.id)
    const query = filter.q.toLowerCase().split(/\s+/).filter(Boolean)

    row.name.replaceChildren(...[UI2.highlight(model.name, query)].flat())
    row.idNode.replaceChildren(...[UI2.highlight(model.id, query)].flat())

    return row
  }

  function head(key, label, count) {
    if (!heads.has(key))
      heads.set(key, h('div.md-group', { 'data-key': `g:${key}` }, h('span'), h('span.num')))

    const node = heads.get(key)

    node.firstChild.textContent = label
    node.lastChild.textContent = String(count)

    return node
  }

  function mark() {
    const current = store.get(field)

    for (const row of rows.values()) {
      const on = row.dataset.id === current

      row.toggleAttribute('data-on', on)
      row.toggleAttribute('data-open', Boolean(opened) && row.dataset.id === opened())
      row.pick.setAttribute('aria-checked', String(on))
    }

    const picks = [...list.querySelectorAll('.md-pick:not(:disabled)')]
    const first = picks.find((pick) => pick.parentElement.dataset.id === marked()) || picks[0]

    for (const pick of picks) pick.tabIndex = pick === first ? 0 : -1
    move()
  }

  list.addEventListener('keydown', (event) => {
    const picks = [...list.querySelectorAll('.md-pick:not(:disabled)')]
    const at = picks.indexOf(document.activeElement)

    if (at < 0) return

    const step = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: picks.length - 1,
    }[event.key]

    if (step === undefined) return

    event.preventDefault()

    const next = picks[Math.max(0, Math.min(step, picks.length - 1))]

    next.focus()
    if (preview) preview(next.parentElement.dataset.id)
  })

  if (preview)
    list.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || !event.target.matches('.md-pick')) return

      event.preventDefault()
      MD.choose(role, event.target.parentElement.dataset.id)
    })

  /* column titles */

  const titles = columns ? h('div.md-row.md-head') : null

  function paintTitles() {
    if (!titles) return

    const column = (name, label, sort, tip) => {
      const on = filter.sort === sort

      const node = h(
        'span.md-cell',
        {
          'data-col': name,
          'aria-sort': on
            ? sort === 'price' || sort === 'name'
              ? 'ascending'
              : 'descending'
            : undefined,
        },
        sort
          ? h(
              'button.th-sort',
              { type: 'button', onclick: () => filter.set({ sort: on ? 'lab' : sort }) },
              label,
              icon('arrow-down'),
            )
          : label,
      )

      return tip ? UI2.tooltip(node, tip) : node
    }

    const total = filter.matches().length
    const all = source.models.length

    const name = h(
      'span.md-who.md-count',
      { 'aria-live': 'polite' },
      total === all ? `${all} models` : `${total} of ${all} models`,
      filter.active() &&
        UI2.button({
          label: 'Clear filters',
          variant: 'link',
          size: 'xs',
          onClick: () => filter.clear(),
        }),
    )

    const priced = !source.unknown

    titles.replaceChildren(
      name,
      ...(!priced
        ? [h('span.md-cell', { 'data-col': 'note' }, 'No prices from this server')]
        : role === 'stt'
          ? [
              column('released', 'Released', 'new'),
              column(
                'month',
                '30 days',
                null,
                `Your last 30 days (${MD.month.minutes.toFixed(1)} min) at this price`,
              ),
              column('min', 'Per minute', 'price'),
            ]
          : [
              column('context', 'Context'),
              column('released', 'Released', 'new'),
              column(
                'month',
                '30 days',
                null,
                `Your last 30 days (${UI2.fmt.compact(MD.month.tokensIn)} tokens in, ${UI2.fmt.compact(MD.month.tokensOut)} out) at this price`,
              ),
              column('in', 'In /1M', 'price'),
              column('out', 'Out /1M'),
            ]),
      h('span.md-check-space'),
    )
  }

  /* states */

  const skeletons = () =>
    h(
      'div.md-list',
      { 'data-look': look, 'aria-hidden': 'true' },
      Array.from({ length: look === 'cards' ? 6 : 9 }, (_, index) =>
        h(
          'div.md-row',
          h(
            'span.md-tile',
            h('span.skeleton', { style: { width: '16px', height: '16px', borderRadius: '5px' } }),
          ),
          h(
            'span.md-who',
            h('span.md-line', UI2.skeleton(96 + ((index * 37) % 70), 11)),
            look === 'rail' ? null : h('span.md-line', UI2.skeleton(130 + ((index * 53) % 80), 9)),
          ),
          look === 'cards'
            ? h('span.md-cardfoot', UI2.skeleton(80, 10))
            : look === 'rail'
              ? h('span.md-price', UI2.skeleton(46, 10))
              : (role === 'stt'
                  ? ['released', 'month', 'min']
                  : ['context', 'released', 'month', 'in', 'out']
                ).map((col) =>
                  h(
                    'span.md-cell',
                    { 'data-col': col },
                    UI2.skeleton(col === 'released' ? 54 : 40, 10),
                  ),
                ),
          h('span.md-check', { style: { visibility: 'hidden' } }),
        ),
      ),
    )

  function manual(autofill = '') {
    const input = UI2.input({
      value: autofill || (MD.modelOf(role)?.custom ? store.get(field) : ''),
      label: 'Model id',
      placeholder: role === 'stt' ? 'whisper-large-v3' : 'llama-3.3-70b',
      onEnter: () => use(),
      attrs: { class: 'input mono md-manual-input' },
    })

    const use = () => {
      const id = input.value.trim()

      if (id) MD.choose(role, id)
    }

    return h(
      'div.md-manual',
      input,
      UI2.button({ label: 'Use model', variant: 'secondary', onClick: use }),
    )
  }

  const errorPanel = () =>
    h(
      'div.md-state',
      h('div.empty-media', icon('unplug')),
      h(
        'div.empty-header',
        h('div.empty-title', 'Could not list models'),
        h('div.empty-description', source.error),
      ),
      manual(),
      UI2.button({
        label: 'Try again',
        icon: 'rotate-cw',
        variant: 'ghost',
        size: 'sm',
        onClick: () => source.refresh(),
      }),
    )

  const nothing = () => {
    const id = filter.typed()

    return h(
      'div.md-state',
      h('div.empty-media', icon('search-x')),
      h(
        'div.empty-header',
        h(
          'div.empty-title',
          filter.q.trim() ? `No model matches “${filter.q.trim()}”` : 'No model in these labs',
        ),
      ),
      h(
        'div.md-state-actions',
        id &&
          UI2.button({
            label: `Use “${id}” as the id`,
            variant: 'secondary',
            size: 'sm',
            onClick: () => MD.choose(role, id),
          }),
        UI2.button({
          label: 'Clear filters',
          variant: id ? 'ghost' : 'secondary',
          size: 'sm',
          onClick: () => filter.clear(),
        }),
      ),
    )
  }

  /* draw */

  function ordered() {
    const found = filter.matches()
    const nodes = []

    if (source.unknown && !found.every((model) => MD.likely(role, model))) {
      const likely = found.filter((model) => MD.likely(role, model))
      const rest = found.filter((model) => !MD.likely(role, model))

      for (const [label, part] of [
        [role === 'stt' ? 'Looks like speech to text' : 'Looks like text', likely],
        ['Other ids from this server', rest],
      ])
        if (part.length)
          nodes.push(head(label, label, part.length), ...part.map((model) => getRow(model)))
    } else if (groups && source.models.length > 15 && filter.sort === 'lab' && !filter.q.trim()) {
      let last = ''

      for (const model of found) {
        if (model.lab !== last)
          nodes.push(
            head(model.lab, model.labName, found.filter((item) => item.lab === model.lab).length),
          )

        last = model.lab
        nodes.push(getRow(model))
      }
    } else nodes.push(...found.map((model) => getRow(model)))

    const live = source.live?.length && liveOpen ? filter.matches(source.live) : []

    if (live.length)
      nodes.push(
        head(
          'live',
          'Live only. OpenYap sends a finished recording, so it cannot use them',
          live.length,
        ),
        ...live.map((model) => getRow(model, true)),
      )

    return nodes
  }

  let key = ''

  function draw() {
    const next =
      source.status === 'ready' ? (filter.matches().length ? 'list' : 'nothing') : source.status

    const listKey = `${source.key?.ref}${source.unknown}`

    if (listKey !== key) {
      key = listKey
      rows.clear()
      heads.clear()
      tags = MD.tags(role, source.models)
    } else if (next === 'list' && status === 'loading') tags = MD.tags(role, source.models)

    paintTitles()

    if (next === 'list') {
      const nodes = ordered()
      const glide = list.querySelector('.glide')
      const change = () => list.replaceChildren(glide, ...nodes)

      if (status === 'list')
        UI2.flip(list, change, { selector: ':scope > :not(.glide)', duration: 320 })
      else change()

      if (status !== 'list') {
        box.replaceChildren(...[titles, list].filter(Boolean))
        if (status) UI2.stagger([...list.querySelectorAll('.md-row, .md-group')].slice(0, 16))
      }
    } else if (next === 'loading') {
      box.replaceChildren(
        ...[
          titles &&
            h(
              'div.md-row.md-head',
              h('span.md-who.md-count', h('span.text-shimmer', 'Loading models')),
            ),
          skeletons(),
        ].filter(Boolean),
      )
    } else {
      const panel = next === 'error' ? errorPanel() : nothing()

      box.replaceChildren(panel)
      if (status && status !== next)
        void UI2.animate(panel, [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'none' },
        ])
    }

    status = next

    const live = source.status === 'ready' ? filter.matches(source.live || []).length : 0
    const hidden = live > 0 && next === 'list'

    foot.hidden = !hidden
    if (hidden)
      foot.replaceChildren(
        UI2.button({
          label: liveOpen
            ? 'Hide live-only models'
            : `Show ${live} live-only model${live === 1 ? '' : 's'}`,
          icon: liveOpen ? 'eye-off' : 'eye',
          variant: 'ghost',
          size: 'xs',
          onClick: () => {
            liveOpen = !liveOpen
            draw()
          },
        }),
      )

    mark()
  }

  filter.onChange(draw)
  life.on(field, mark)
  draw()

  // Scrolls a pane so that the model in use is in its middle.
  const reveal = (pane) => {
    const row = list.querySelector('.md-row[data-on]')

    if (row) pane.scrollTop = row.offsetTop - (pane.clientHeight - row.offsetHeight) / 2
  }

  return { el: h('div.md-listwrap', box, foot), mark, reveal }
}

/* ---------- current model ---------- */

MD.idLine = (model) =>
  h(
    'span.md-line',
    h('span.md-id.mono.truncate', model.id),
    UI2.copyButton(model.id, { label: `Copy ${model.id}`, size: 'icon-2xs' }),
  )

MD.monthText = (role, model) => {
  const value = MD.monthly(role, model)

  if (value === null) return null

  return `${value === 0 ? 'Free' : MD.money(value)} for your last 30 days`
}

MD.refresh = (source) => {
  const node = UI2.button({
    icon: 'refresh-cw',
    variant: 'ghost',
    size: 'icon-sm',
    tooltip: 'Reload the list',
    ariaLabel: 'Reload the list',
    onClick: () => source.refresh(),
  })

  source.onChange(() => {
    node.querySelector('.icon').classList.toggle('spin', source.status === 'loading')
  })

  return node
}

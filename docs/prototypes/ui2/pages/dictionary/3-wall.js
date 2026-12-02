// A: every word is a chip on one board. One field adds and finds.
const { h, icon, store } = UI2
const D = UI2.dictionary

let order = 'new'

D.wall = function wall(el, ctx) {
  const chips = new Map()
  const selected = new Set()
  let query = ''
  let anchor = null
  let source = null
  let flights = new Set()

  const host = h('div.dc-chips', {
    role: 'listbox',
    'aria-multiselectable': 'true',
    'aria-label': 'Dictionary words',
  })

  const board = h('div.dc-board', { tabindex: '-1' }, host)
  const empty = h('div.dc-empty')
  const count = D.counter()

  const field = D.addField({
    placeholder: 'Add a word, or paste a list',
    onQuery: (text) => {
      query = text
      paint()
    },
    onAdd: () => board.scrollTo({ top: 0, behavior: UI2.reduced() ? 'auto' : 'smooth' }),
    onExisting: (list) => list.forEach((word) => D.flash(chips.get(word))),
    onDown: () => focusChip(shown()[0]),
  })

  const sorter = UI2.toggleGroup({
    label: 'Order',
    size: 'xs',
    value: order,
    items: [
      { value: 'new', label: 'Newest' },
      { value: 'az', label: 'A to Z' },
    ],
    onChange: (value) => {
      order = value
      paint()
    },
  })

  const bar = D.selectionBar({
    onAll: () => select(shown()),
    onCopy: () => D.copy(shown().filter((word) => selected.has(word))),
    onDelete: () => D.remove([...selected]),
    onClear: () => select([]),
  })

  const normal = h('div.dc-foot-row', count, h('span.dc-space'), sorter)
  const foot = h('div.dc-foot', normal, bar)
  const note = D.notice(ctx)

  const card = h(
    'div.card.dc-wall',
    { 'data-fill': !ctx.embedded },
    h('div.dc-wall-head', field.el),
    board,
    foot,
  )

  el.classList.add('dc')
  el.append(note.el, card)

  /* ---------- chips ---------- */

  function shown() {
    const list = order === 'az' ? D.sort(D.words()) : [...D.words()].reverse()

    if (!query) return list

    const hit = list.filter((word) => D.plain(word).includes(D.plain(query)))

    return [...hit, ...list.filter((word) => !hit.includes(word))]
  }

  function chip(word) {
    const label = h('span.dc-chip-label')

    const node = h(
      'div.dc-chip',
      { role: 'option', tabindex: '-1' },
      label,
      h(
        'span.dc-chip-x',
        {
          'aria-hidden': 'true',
          onclick: (event) => {
            event.stopPropagation()
            D.remove([node.word])
          },
          onpointerdown: (event) => event.stopPropagation(),
          ondblclick: (event) => event.stopPropagation(),
        },
        icon('x', { size: 11, strokeWidth: 2.6 }),
      ),
    )

    node.word = word
    node.label = label
    node.addEventListener('click', (event) => onClick(node.word, event))
    node.addEventListener('dblclick', () => startEdit(node))

    node.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      openMenu(node)
    })

    return node
  }

  function startEdit(node) {
    select([])

    D.edit(node.label, node.word, {
      onMove: (to) => {
        chips.delete(node.word)
        node.word = to
        chips.set(to, node)
      },
      onExisting: (word) => D.flash(chips.get(word)),
      onDone: (_, focused) => focused && focusChip(node.word),
    })
  }

  function openMenu(node) {
    const list = selected.has(node.word) && selected.size > 1 ? [...selected] : [node.word]

    UI2.menu(
      node,
      [
        list.length === 1 && {
          label: 'Edit',
          icon: 'pencil',
          hint: '↵',
          onSelect: () => startEdit(node),
        },
        {
          label: list.length === 1 ? 'Copy' : `Copy ${list.length} words`,
          icon: 'copy',
          onSelect: () => D.copy(list),
        },
        {
          label: list.length === 1 ? 'Delete' : `Delete ${list.length} words`,
          icon: 'trash-2',
          hint: '⌫',
          variant: 'destructive',
          onSelect: () => D.remove(list),
        },
      ].filter(Boolean),
      { align: 'start' },
    )
  }

  /* ---------- selection and keyboard ---------- */

  function select(list) {
    selected.clear()
    for (const word of list) selected.add(word)

    paintSelection()
  }

  function paintSelection() {
    for (const [word, node] of chips) node.setAttribute('aria-selected', String(selected.has(word)))

    bar.update(selected.size || bar.last || 1, D.words().length)
    if (selected.size) bar.last = selected.size

    foot.toggleAttribute('data-selecting', selected.size > 0)
    bar.inert = !selected.size
    normal.inert = selected.size > 0
  }

  function toggle(word) {
    if (selected.has(word)) selected.delete(word)
    else selected.add(word)

    anchor = word
    paintSelection()
  }

  function range(word) {
    const list = shown()
    const [a, b] = [list.indexOf(anchor ?? word), list.indexOf(word)].sort((x, y) => x - y)

    select([...selected, ...list.slice(Math.max(0, a), b + 1)])
  }

  function onClick(word, event) {
    focusChip(word)
    if (event.shiftKey) range(word)
    else if (event.metaKey || event.ctrlKey || selected.size) toggle(word)
    else anchor = word
  }

  function focusChip(word) {
    const node = chips.get(word)

    if (!node) return

    for (const other of chips.values()) other.tabIndex = -1

    node.tabIndex = 0
    node.focus({ preventScroll: true })
    node.scrollIntoView({ block: 'nearest' })
  }

  // Up and down go to the closest chip of the next row.
  function vertical(node, step) {
    const box = node.getBoundingClientRect()
    let best = null

    for (const other of chips.values()) {
      const target = other.getBoundingClientRect()
      const rows = Math.round((target.top - box.top) / 44) * step

      if (rows < 1) continue

      const score = rows * 10000 + Math.abs(target.left - box.left)

      if (!best || score < best.score) best = { other, score }
    }

    return best?.other.word
  }

  host.addEventListener('keydown', (event) => {
    const node = event.target.closest('.dc-chip')

    if (!node || event.target !== node) return

    const list = shown()
    const index = list.indexOf(node.word)
    const command = event.metaKey || event.ctrlKey
    let next

    if (event.key === 'ArrowRight') next = list[index + 1]
    else if (event.key === 'ArrowLeft') next = list[index - 1]
    else if (event.key === 'ArrowDown') next = vertical(node, 1)
    else if (event.key === 'ArrowUp') {
      next = vertical(node, -1)
      if (!next) field.input.focus()
    } else if (event.key === 'Home') next = list[0]
    else if (event.key === 'End') next = list.at(-1)
    else if (event.key === 'Enter' || event.key === 'F2') startEdit(node)
    else if (event.key === ' ') toggle(node.word)
    else if (event.key === 'Backspace' || event.key === 'Delete') {
      const gone = selected.size ? [...selected] : [node.word]
      const rest = list.filter((word) => !gone.includes(word))

      D.remove(gone)
      focusChip(rest[Math.min(index, rest.length - 1)] ?? '')
      if (!rest.length) field.input.focus()
    } else if (command && event.key.toLowerCase() === 'a') select(list)
    else if (command && event.key.toLowerCase() === 'c')
      D.copy(selected.size ? [...selected] : [node.word])
    else if (event.key === 'Escape' && selected.size) select([])
    else return

    event.preventDefault()
    event.stopPropagation()

    if (next) {
      focusChip(next)
      if (event.shiftKey) range(next)
    }
  })

  board.addEventListener('click', (event) => {
    if (event.target === board || event.target === host) select([])
  })

  board.addEventListener('scroll', () => {
    card.toggleAttribute('data-scrolled', board.scrollTop > 2)
  })

  /* ---------- paint ---------- */

  function paint() {
    const list = shown()
    const live = new Set(D.words())

    D.flip(
      host,
      '.dc-chip:not([data-ghost])',
      () => {
        for (const [word] of chips) if (!live.has(word)) chips.delete(word)

        for (const word of list) {
          if (!chips.has(word)) chips.set(word, chip(word))

          const node = chips.get(word)
          const hit = !query || D.plain(word).includes(D.plain(query))

          node.toggleAttribute('data-dim', !hit)
          node.label.replaceChildren(...D.marked(word, query))
          node.label.title = word.length > 40 ? word : ''
        }

        D.place(
          host,
          list.map((word) => chips.get(word)),
        )
      },
      { from: (node) => (flights.has(node.word) ? source : null) },
    )

    for (const word of [...selected]) if (!live.has(word)) selected.delete(word)

    if (![...chips.values()].some((node) => node.tabIndex === 0) && list[0])
      chips.get(list[0]).tabIndex = 0

    host.toggleAttribute('data-roomy', D.words().length <= 40)
    sorter.hidden = D.words().length < 8
    foot.hidden = !D.words().length
    count.update()
    paintSelection()
    paintEmpty()
  }

  function paintEmpty() {
    const none = !D.words().length

    board.toggleAttribute('data-empty', none)
    if (none === Boolean(empty.isConnected)) return
    if (!none) return empty.remove()

    const demo = D.example({ onAdd: () => D.add('Claude Code') })

    empty.replaceChildren(demo)
    board.append(empty)
    demo.play()
  }

  const stop = store.on('dictionary', (next, previous) => {
    const fresh = next.filter((word) => !previous.includes(word))

    // One word typed in the field flies to its place. A pasted list pops in.
    flights = new Set(fresh.length === 1 && field.input.value.trim() ? fresh : [])
    source = field.textBox()
    paint()
    flights = new Set()
  })

  paint()
  if (D.words().length) UI2.stagger([...host.children].slice(0, 60), { step: 10 })

  const unfill = ctx.embedded ? () => {} : D.fill(el, ctx)

  return () => {
    stop()
    note.stop()
    unfill()
  }
}

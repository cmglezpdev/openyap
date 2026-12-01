// B: a printed index. Letters merge while there are few words, and split as the list grows.
const { h, icon, store } = UI2
const D = UI2.dictionary

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#']

const letterOf = (word) => {
  const first = D.plain(word)[0]?.toUpperCase()

  return /[A-Z]/.test(first) ? first : '#'
}

// [{ label, letters, words }]
function groups(words) {
  const list = D.sort(words)
  const least = list.length <= 8 ? Infinity : list.length < 60 ? 4 : 3
  const out = []
  let open = null

  for (const letter of LETTERS) {
    const own = list.filter((word) => letterOf(word) === letter)

    if (!own.length) continue
    if (!open) out.push((open = { letters: [], words: [] }))

    open.letters.push(letter)
    open.words.push(...own)
    if (open.words.length >= least) open = null
  }

  if (open && out.length > 1) {
    const last = out.pop()

    out.at(-1).letters.push(...last.letters)
    out.at(-1).words.push(...last.words)
  }

  for (const group of out)
    group.label =
      group.letters.length > 1 ? `${group.letters[0]}–${group.letters.at(-1)}` : group.letters[0]

  return out
}

D.index = function index(el, ctx) {
  const rows = new Map()
  const sections = new Map()
  const selected = new Set()
  let anchor = null
  let query = ''
  let shown = []

  const field = D.addField({
    placeholder: 'Add a word, or paste a list',
    look: 'input',
    onAdd: (list) => {
      if (query) clearSearch()

      for (const word of list.slice(0, 40).reverse()) D.flash(rows.get(word))
    },
    onExisting: (list) => {
      if (query) clearSearch()

      for (const word of list) D.flash(rows.get(word))
    },
  })

  const search = UI2.input({
    icon: 'search',
    placeholder: 'Search',
    label: 'Search words',
    end: [
      UI2.kbd('⌘F'),
      UI2.button({
        icon: 'x',
        variant: 'ghost',
        size: 'icon-2xs',
        ariaLabel: 'Clear search',
        onClick: () => {
          clearSearch()
          search.input.focus()
        },
      }),
    ],
    onInput: (value) => {
      query = value.trim()
      search.toggleAttribute('data-text', Boolean(query))
      paint()
    },
    attrs: {
      onkeydown: (event) => {
        if (event.key !== 'Escape' || !search.input.value) return

        event.stopPropagation()
        clearSearch()
      },
    },
  })

  search.classList.add('dc-search')

  function clearSearch() {
    search.input.value = ''
    search.removeAttribute('data-text')
    query = ''
    paint()
  }

  const bar = D.selectionBar({
    onAll: () => select(shown),
    onCopy: () => D.copy(D.sort([...selected])),
    onDelete: () => D.remove([...selected]),
    onClear: () => select([]),
  })

  const tools = h('div.dc-tools', field.el, search)
  const head = h('div.sticky-bar.dc-index-head', tools, bar)
  const host = h('div.dc-sections')
  const rail = h('div.dc-rail', { role: 'group', 'aria-label': 'Jump to a letter' })
  const bubble = h('span.dc-rail-bubble', { 'aria-hidden': 'true' })
  const count = D.counter()
  const body = h('div.dc-index', host, rail)
  const empty = h('div')
  const note = D.notice(ctx)

  if (ctx.embedded) head.classList.remove('sticky-bar')

  el.classList.add('dc')
  el.append(head, note.el, body, empty)

  /* ---------- rows ---------- */

  function row(word) {
    const label = h('button.dc-row-label', { type: 'button', onclick: () => startEdit(node) })

    const box = UI2.checkbox({ label: `Select ${word}` })

    const node = h(
      'li.dc-row',
      h('span.dc-row-check', box),
      label,
      UI2.button({
        icon: 'trash-2',
        variant: 'ghost',
        size: 'icon-xs',
        class: 'dc-row-delete',
        ariaLabel: `Delete ${word}`,
        tooltip: 'Delete',
        onClick: () => removeOne(node),
      }),
    )

    Object.assign(node, { word, label, box })

    box.addEventListener('click', (event) => {
      if (event.shiftKey && anchor && shown.includes(anchor)) {
        const [a, b] = [shown.indexOf(anchor), shown.indexOf(node.word)].sort((x, y) => x - y)

        for (const item of shown.slice(a, b + 1)) selected.add(item)
      } else if (box.checked) selected.add(node.word)
      else selected.delete(node.word)

      anchor = node.word
      paintSelection()
    })

    node.addEventListener('keydown', (event) => {
      if (event.target.closest('input')) return

      const at = shown.indexOf(node.word)
      const part = event.target.closest('.checkbox') ? 'box' : 'label'
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]

      if (step) {
        const next = rows.get(shown[at + step])

        if (next) next[part].focus()
        else if (step < 0) field.input.focus()
      } else if (event.key === 'Backspace' || event.key === 'Delete') removeOne(node)
      else if (event.key === 'Escape' && selected.size) select([])
      else return

      event.preventDefault()
      event.stopPropagation()
    })

    return node
  }

  function removeOne(node) {
    const at = shown.indexOf(node.word)
    const focused = node.contains(document.activeElement)
    const next = shown[at + 1] ?? shown[at - 1]

    D.remove([node.word])
    if (!focused) return
    if (next) rows.get(next)?.label.focus({ preventScroll: true })
    else field.input.focus()
  }

  function startEdit(node) {
    D.edit(node.label, node.word, {
      onMove: (to) => {
        rows.delete(node.word)
        if (selected.delete(node.word)) selected.add(to)

        node.word = to
        rows.set(to, node)
      },
      onExisting: (word) => D.flash(rows.get(word)),
      onDone: (result, focused) => {
        if (focused) node.label.focus({ preventScroll: true })
        if (result) D.reveal(node)
      },
    })
  }

  function select(list) {
    selected.clear()
    for (const word of list) selected.add(word)

    paintSelection()
  }

  function paintSelection() {
    for (const [word, node] of rows) {
      node.box.checked = selected.has(word)
      node.toggleAttribute('data-selected', selected.has(word))
    }

    const on = selected.size > 0

    if (on) bar.update(selected.size, shown.length)

    head.toggleAttribute('data-selecting', on)
    body.toggleAttribute('data-selecting', on)
    bar.inert = !on
    tools.inert = on
  }

  /* ---------- letter rail ---------- */

  const letters = LETTERS.map((letter) =>
    h('button.dc-rail-letter', { type: 'button', tabindex: '-1', 'data-letter': letter }, letter),
  )

  rail.append(...letters, bubble)

  const firstOf = (letter) => shown.find((word) => letterOf(word) === letter)

  function jump(letter, smooth) {
    const node = rows.get(firstOf(letter))

    if (!node) return

    const group = node.closest('.dc-section')
    const target = group.letters.length > 1 && group.letters[0] !== letter ? node : group
    const top = target.getBoundingClientRect().top - ctx.scroller.getBoundingClientRect().top

    ctx.scroller.scrollTo({
      top: ctx.scroller.scrollTop + top - head.offsetHeight - 6,
      behavior: smooth && !UI2.reduced() ? 'smooth' : 'auto',
    })
  }

  function scrub(event, smooth) {
    const enabled = letters.filter((node) => !node.disabled)

    if (!enabled.length) return

    const near = enabled.reduce((best, node) => {
      const box = node.getBoundingClientRect()
      const far = Math.abs(event.clientY - (box.top + box.height / 2))

      return !best || far < best.far ? { node, far } : best
    }, null).node

    const letter = near.dataset.letter

    if (bubble.textContent !== letter || bubble.dataset.on === undefined) jump(letter, smooth)

    bubble.textContent = letter
    bubble.dataset.on = ''
    bubble.style.transform = `translateY(${near.offsetTop + near.offsetHeight / 2 - 18}px)`
  }

  rail.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    rail.setPointerCapture(event.pointerId)
    scrub(event, true)
  })

  rail.addEventListener('pointermove', (event) => {
    if (rail.hasPointerCapture(event.pointerId)) scrub(event, false)
  })

  for (const name of ['pointerup', 'pointercancel'])
    rail.addEventListener(name, () => delete bubble.dataset.on)

  function paintRail() {
    const long = ctx.scroller.scrollHeight > ctx.scroller.clientHeight + 120

    body.toggleAttribute('data-rail', long && shown.length > 40 && !ctx.embedded)
    for (const node of letters) node.disabled = !firstOf(node.dataset.letter)

    paintActive()
  }

  function paintActive() {
    const top = ctx.scroller.getBoundingClientRect().top + head.offsetHeight + 24
    let active = null

    for (const node of host.children)
      if (node.dataset.ghost === undefined && (!active || node.getBoundingClientRect().top <= top))
        active = node

    if (ctx.scroller.scrollTop + ctx.scroller.clientHeight >= ctx.scroller.scrollHeight - 2)
      active = host.lastElementChild || active

    for (const node of letters)
      node.toggleAttribute('data-active', Boolean(active?.letters?.includes(node.dataset.letter)))
  }

  ctx.scroller.addEventListener('scroll', paintActive, { passive: true })

  /* ---------- paint ---------- */

  function paint() {
    const all = D.words()
    const live = new Set(all)

    const list = query ? all.filter((word) => D.plain(word).includes(D.plain(query))) : all

    const parts = groups(list)

    shown = parts.flatMap((part) => part.words)
    for (const word of [...selected]) if (!live.has(word)) selected.delete(word)

    D.flip(host, '.dc-row:not([data-ghost])', () => {
      for (const word of [...rows.keys()]) if (!live.has(word)) rows.delete(word)

      const nodes = parts.map((part) => {
        // A section keeps its node by its first letter, so merging letters does not rebuild it.
        const id = part.letters[0]

        if (!sections.has(id)) {
          const heading = h('h3.dc-letter')
          const items = h('ul.dc-rows')

          sections.set(
            id,
            Object.assign(h('section.dc-section', heading, items), { heading, items }),
          )
        }

        const section = sections.get(id)

        section.letters = part.letters

        section.heading.textContent =
          parts.length > 1 || part.letters.length === 1 ? part.label : ''

        section.heading.hidden = all.length <= 8
        section.setAttribute('aria-label', part.label)

        D.place(
          section.items,
          part.words.map((word) => {
            if (!rows.has(word)) rows.set(word, row(word))

            const node = rows.get(word)

            node.label.replaceChildren(...D.marked(word, query))
            node.box.setAttribute('aria-label', `Select ${word}`)
            node.querySelector('.dc-row-delete').setAttribute('aria-label', `Delete ${word}`)

            return node
          }),
        )

        return section
      })

      D.place(host, nodes)
    })

    search.hidden = all.length <= 12
    body.hidden = !list.length
    body.toggleAttribute('data-few', all.length <= 8)
    tools.toggleAttribute('data-search', !search.hidden)
    count.update(query ? list.length : all.length, query ? all.length : 0)
    count.hidden = !all.length
    paintSelection()
    paintEmpty(all, list)
    paintRail()
  }

  function paintEmpty(all, list) {
    const kind = !all.length ? 'none' : !list.length ? `miss ${query}` : ''

    if (empty.dataset.kind === kind) return

    empty.dataset.kind = kind
    empty.replaceChildren()

    if (kind === 'none') {
      const demo = D.example({ onAdd: () => D.add('Claude Code') })

      empty.append(h('div.dc-empty', demo))
      demo.play()
    } else if (kind) {
      const word = query

      empty.append(
        UI2.empty({
          icon: 'search-x',
          title: `No word matches ${word}`,
          actions: UI2.button({
            label: `Add ${word}`,
            icon: 'plus',
            variant: 'secondary',
            onClick: () => {
              clearSearch()

              const { added } = D.add(word)

              D.flash(rows.get(added[0]))
            },
          }),
        }),
      )
    }
  }

  function onKey(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f' && !search.hidden) {
      event.preventDefault()
      search.input.focus()
      search.input.select()
    }
  }

  window.addEventListener('keydown', onKey)

  ctx.setActions(count)

  const stop = store.on('dictionary', paint)
  const observer = new ResizeObserver(paintRail)

  observer.observe(host)
  observer.observe(ctx.scroller)

  const unfill = D.fill(el, ctx)

  paint()
  requestAnimationFrame(paintRail)
  UI2.stagger(host.children, { step: 30 })

  return () => {
    stop()
    note.stop()
    unfill()
    observer.disconnect()
    ctx.scroller.removeEventListener('scroll', paintActive)
    window.removeEventListener('keydown', onKey)
  }
}

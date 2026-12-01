// C: the words on the left, and on the right the dictations each word changed.
const { h, icon, store } = UI2
const D = UI2.dictionary

let order = 'used'
let current = null

D.context = function context(el, ctx) {
  const rows = new Map()
  let query = ''
  let dismissed = store.get('dictionaryDismissed') || []

  const host = h('div.dc-list-rows', { role: 'listbox', 'aria-label': 'Dictionary words' })
  const track = h('div.dc-list-track', host)
  const list = h('div.dc-list', track)
  const pane = h('div.dc-pane')
  const count = D.counter()
  const strip = h('div.dc-suggest')
  const glide = UI2.glide(track, () => rows.get(current), { class: 'dc-list-glide' })
  const note = D.notice(ctx)

  const field = D.addField({
    placeholder: 'Add or find',
    onQuery: (text) => {
      const changed = query !== text

      query = text
      if (changed) paint()
      if (changed && text) list.scrollTop = 0
    },
    onAdd: (words) => {
      pick(words.at(-1), true)
      for (const word of words.slice(0, 40)) D.flash(rows.get(word))
    },
    onExisting: (words) => {
      pick(words[0], true)
      D.flash(rows.get(words[0]))
    },
    onDown: () => focusRow(shown()[0]),
  })

  const sorter = UI2.button({
    icon: 'arrow-down-up',
    variant: 'ghost',
    size: 'icon-xs',
    tooltip: 'Sort',
    onClick: () =>
      UI2.menu(
        sorter,
        () =>
          [
            ['used', 'Most corrected'],
            ['az', 'A to Z'],
            ['new', 'Newest'],
          ].map(([value, label]) => ({
            label,
            checked: order === value,
            onSelect: () => {
              order = value
              paint()
            },
          })),
        { align: 'end' },
      ),
  })

  const left = h(
    'div.dc-left',
    field.el,
    list,
    h('div.dc-left-foot', count, h('span.dc-space'), sorter),
  )

  const frame = h('div.card.dc-context', { 'data-fill': !ctx.embedded }, left, pane)

  el.classList.add('dc', 'dc-column')
  el.append(note.el, strip, frame)

  /* ---------- list ---------- */

  function shown() {
    const all = D.words()

    const sorted =
      order === 'new'
        ? [...all].reverse()
        : order === 'az'
          ? D.sort(all)
          : D.sort(all).sort((a, b) => D.look(b).count - D.look(a).count)

    return query ? sorted.filter((word) => D.plain(word).includes(D.plain(query))) : sorted
  }

  function row(word) {
    const label = h('span.truncate')
    const times = h('span.dc-times.num')

    const node = h(
      'div.dc-list-row',
      { role: 'option', tabindex: '-1', onclick: () => focusRow(node.word) },
      label,
      times,
    )

    return Object.assign(node, { word, label, times })
  }

  function focusRow(word) {
    if (!rows.has(word)) return

    pick(word)
    rows.get(word).focus({ preventScroll: true })
  }

  function pick(word, scroll) {
    const changed = current !== word

    current = word
    paintCurrent()
    if (scroll || changed) D.reveal(rows.get(word), { smooth: scroll, pad: 6 })
    if (changed) drawPane()
  }

  function paintCurrent() {
    for (const [word, node] of rows) {
      node.setAttribute('aria-selected', String(word === current))
      node.tabIndex = word === current ? 0 : -1
    }

    glide()
  }

  host.addEventListener('keydown', (event) => {
    const words = shown()
    const at = words.indexOf(current)
    let next

    if (event.key === 'ArrowDown') next = words[at + 1]
    else if (event.key === 'ArrowUp') {
      next = words[at - 1]
      if (!next) field.input.focus()
    } else if (event.key === 'Home') next = words[0]
    else if (event.key === 'End') next = words.at(-1)
    else if (event.key === 'Enter' || event.key === 'F2') pane.querySelector('.dc-title')?.click()
    else if (event.key === 'Backspace' || event.key === 'Delete') removeCurrent(true)
    else return

    event.preventDefault()
    event.stopPropagation()
    if (next) focusRow(next)
  })

  function removeCurrent(refocus) {
    const words = shown()
    const at = words.indexOf(current)
    const next = words[at + 1] ?? words[at - 1]
    const gone = current

    if (next) pick(next)

    D.remove([gone])
    if (refocus && next) rows.get(next)?.focus({ preventScroll: true })
    else if (!next) field.input.focus()
  }

  /* ---------- suggestions ---------- */

  function paintSuggestions() {
    const items = D.suggestions()
      .filter((item) => !dismissed.includes(item.word))
      .slice(0, 5)

    strip.hidden = !items.length

    const nodes = items.map((item) => {
      const old = [...strip.querySelectorAll('.dc-suggestion:not([data-ghost])')].find(
        (node) => node.word === item.word,
      )

      if (old) return old

      const said = D.look(item.word).heard[0]

      const button = h(
        'button.dc-suggestion-add.press',
        {
          type: 'button',
          'aria-label': `Add ${item.word}`,
          onclick: () => {
            current = item.word
            D.add(item.word)
            D.flash(rows.get(item.word))
            drawPane()
          },
        },
        icon('plus', { size: 13 }),
        item.word,
        h('span.num', String(item.count)),
      )

      UI2.tooltip(
        button,
        said
          ? `Heard as ${said.text}, in ${D.many(item.count, 'dictation')}`
          : D.many(item.count, 'dictation'),
        { side: 'bottom' },
      )

      const node = h(
        'span.dc-suggestion',
        button,
        UI2.button({
          icon: 'x',
          variant: 'ghost',
          size: 'icon-2xs',
          ariaLabel: `Hide ${item.word}`,
          onClick: () => {
            dismissed = [...dismissed, item.word]
            store.set('dictionaryDismissed', dismissed)
            paintSuggestions()
          },
        }),
      )

      node.word = item.word

      return node
    })

    if (!strip.firstChild)
      strip.append(
        h('span.dc-suggest-label', icon('sparkles', { size: 13 }), 'From your dictations'),
      )

    D.flip(strip, '.dc-suggestion:not([data-ghost])', () =>
      D.place(strip, [strip.firstElementChild, ...nodes]),
    )
  }

  /* ---------- pane ---------- */

  function text(parts, kind) {
    const join = (value) => value.trim()
    const [before, word, after] = parts.map(join)

    return [
      before && `${before} `,
      h(`mark.dc-${kind}`, word),
      after && `${/^[.,;:?!]/.test(after) ? '' : ' '}${after}`,
    ]
  }

  function sample(item) {
    return h(
      'article.dc-sample',
      h(
        'div.dc-sample-meta',
        h('span', UI2.fmt.date(item.day)),
        h('span', item.app),
        item.times > 1 && h('span', `${item.times} times`),
      ),
      h('p.dc-sample-raw', text(item.raw, 'heard')),
      h('p.dc-sample-clean', text(item.clean, 'fixed')),
    )
  }

  function drawPane() {
    const word = current

    if (!D.words().length || !word) {
      const demo = D.example({ onAdd: () => D.add('Claude Code') })

      pane.replaceChildren(h('div.dc-empty', demo))
      demo.play()

      return
    }

    const data = D.look(word)

    const title = h(
      'button.dc-title',
      { type: 'button' },
      h('span.dc-title-text', word),
      icon('pencil', { size: 14 }),
    )

    title.addEventListener('click', () =>
      D.edit(title, current, {
        onMove: (to) => {
          const node = rows.get(current)

          rows.delete(current)
          node.word = to
          rows.set(to, node)
          current = to
        },
        onExisting: (match) => D.flash(rows.get(match)),
        onDone: (result) => {
          if (result && result !== word) drawPane()

          ;(pane.querySelector('.dc-title') || title).focus({ preventScroll: true })
        },
      }),
    )

    const head = h(
      'header.dc-pane-head',
      title,
      h('span.dc-space'),
      UI2.button({
        icon: 'trash-2',
        variant: 'ghost',
        size: 'icon-sm',
        tooltip: 'Delete',
        onClick: () => removeCurrent(false),
      }),
    )

    const body = h('div.dc-pane-body')

    if (data.count) {
      const summary = h('span.num')

      body.append(
        h(
          'div.dc-heard-as',
          h('span.muted', 'Heard as'),
          data.heard
            .slice(0, 6)
            .map((item) =>
              h(
                'span.dc-heard-chip',
                item.text,
                data.heard.length > 1 && h('span.num', String(item.count)),
              ),
            ),
        ),
        h(
          'div.dc-evidence',
          h('span', 'Corrected in ', summary, data.count === 1 ? ' dictation' : ' dictations'),
          h('span', `Last on ${UI2.fmt.date(data.last)}`),
        ),
        ...data.examples.map(sample),
      )

      UI2.countUp(summary, data.count, { from: 0, duration: 500 })
    } else
      body.append(
        UI2.empty({
          icon: 'mic',
          title: 'Not corrected yet',
          description: 'The next dictation that misspells it shows here.',
        }),
      )

    pane.replaceChildren(head, body)
    pane.scrollTop = 0
    if (UI2.reduced()) return

    UI2.stagger([title, ...body.children], { step: 40, distance: 8 })

    body.querySelectorAll('mark').forEach((mark, index) => {
      mark.animate([{ backgroundSize: '0% 100%' }, { backgroundSize: '100% 100%' }], {
        duration: 420,
        delay: 160 + Math.min(index * 90, 540),
        easing: UI2.ease.out,
        fill: 'backwards',
      })
    })
  }

  /* ---------- paint ---------- */

  let drawn

  function paint() {
    const all = D.words()
    const live = new Set(all)
    const words = shown()

    // While you search, the first match is the one you see.
    if (!live.has(current) || (query && words.length && !words.includes(current)))
      current = words[0] ?? D.sort(all)[0] ?? null

    D.flip(host, '.dc-list-row:not([data-ghost])', () => {
      for (const word of [...rows.keys()]) if (!live.has(word)) rows.delete(word)

      D.place(
        host,
        words.map((word) => {
          if (!rows.has(word)) rows.set(word, row(word))

          const node = rows.get(word)
          const { count: times } = D.look(word)

          node.label.replaceChildren(...D.marked(word, query))
          node.times.textContent = times || ''

          return node
        }),
      )
    })

    list.toggleAttribute('data-none', Boolean(query) && !words.length)
    list.dataset.hint = query && !words.length ? 'No match. Press ↵ to add it.' : ''
    count.update()
    count.hidden = !all.length
    sorter.hidden = all.length < 4
    frame.toggleAttribute('data-none', !all.length)
    paintCurrent()
    paintSuggestions()
    if (drawn !== current) drawPane()

    drawn = current
  }

  const stop = store.on('dictionary', paint)
  const unfill = ctx.embedded ? () => {} : D.fill(el, ctx)

  paint()
  if (!D.words().length) drawPane()

  return () => {
    stop()
    note.stop()
    unfill()
  }
}

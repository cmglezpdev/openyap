// The word rules, the add field, the inline editor and the motion that the three variants share.
const { h, icon, store } = UI2
const D = UI2.dictionary

const LIMIT = 1000
const MAX = 100

/* ---------- words ---------- */

const words = () => store.get('dictionary')
const fold = (text) => text.normalize('NFC').toLocaleLowerCase()
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
const find = (word) => words().find((item) => fold(item) === fold(word))
const many = (count, noun = 'word') => `${UI2.fmt.int(count)} ${noun}${count === 1 ? '' : 's'}`

const sort = (list) =>
  [...list].sort(new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare)

const parse = (text) => [
  ...new Set(
    text
      .split(/[\n\r,;\t]+/)
      .map((item) => item.trim().replaceAll(/\s+/g, ' '))
      .filter(Boolean),
  ),
]

const isList = (text) => /[\n\r,;\t]/.test(text.trim())

function problem(word) {
  if (!word.trim()) return 'Enter a word'
  if (word.trim().length > MAX) return `Keep each entry to ${MAX} characters or fewer`

  return null
}

// Adds everything in text. Returns { added, existing, error }.
function add(text) {
  const list = parse(text)
  const long = list.filter((word) => problem(word))
  const fresh = []
  const existing = []

  for (const word of list.filter((item) => !problem(item))) {
    const match = find(word) || fresh.find((item) => fold(item) === fold(word))

    if (!match) fresh.push(word)
    else if (!fresh.includes(match)) existing.push(match)
  }

  const room = Math.max(0, LIMIT - words().length)
  const added = fresh.slice(0, room)

  if (added.length) store.set('dictionary', (all) => [...all, ...added])
  if (added.length && list.length > 1) {
    const skipped = [
      existing.length && `${existing.length} already there`,
      long.length && `${long.length} too long`,
      fresh.length > room && `${fresh.length - room} over the limit of ${LIMIT}`,
    ].filter(Boolean)

    UI2.toast(`Added ${many(added.length)}${skipped.length ? `, ${skipped.join(', ')}` : ''}`, {
      type: 'success',
      action: { label: 'Undo', onClick: () => drop(added) },
    })
  }

  let error = null

  if (!list.length) error = 'Enter a word'
  else if (!added.length && fresh.length) error = `The dictionary holds ${LIMIT} words at most`
  else if (!added.length && !existing.length && long.length)
    error = list.length > 1 ? 'Every entry is too long' : problem(list[0])
  else if (!added.length)
    error =
      list.length > 1
        ? `All ${list.length} words are already here`
        : `${existing[0]} is already here`

  return { added, existing, error }
}

const drop = (list) => store.set('dictionary', (all) => all.filter((word) => !list.includes(word)))

function remove(list) {
  const places = list
    .map((word) => [words().indexOf(word), word])
    .filter(([index]) => index >= 0)
    .sort((a, b) => a[0] - b[0])

  if (!places.length) return

  drop(list)

  UI2.toast(places.length === 1 ? `Deleted ${places[0][1]}` : `Deleted ${many(places.length)}`, {
    icon: 'trash-2',
    action: {
      label: 'Undo',
      onClick: () =>
        store.set('dictionary', (all) => {
          const next = [...all]

          for (const [index, word] of places)
            if (!next.includes(word)) next.splice(Math.min(index, next.length), 0, word)

          return next
        }),
    },
  })
}

// Returns { word } or { error, existing }. move(to) runs before the store changes, so a node keeps its identity.
function rename(from, text, move) {
  const to = text.trim().replaceAll(/\s+/g, ' ')
  const error = problem(to)

  if (error) return { error }
  if (to === from) return { word: to }

  const match = words().find((item) => item !== from && fold(item) === fold(to))

  if (match) return { error: `${match} is already here`, existing: match }

  move?.(to)
  store.set('dictionary', (all) => all.map((word) => (word === from ? to : word)))

  return { word: to }
}

function copy(list) {
  void navigator.clipboard?.writeText(list.join('\n')).catch(() => {})
  UI2.toast(`Copied ${many(list.length)}`, { type: 'success' })
}

/* ---------- motion ---------- */

const springCss = () =>
  getComputedStyle(UI2.win()).getPropertyValue('--spring-soft').trim().replaceAll(/\s+/g, ' ')

let spring = null

const springy = () => (spring ??= springCss() || UI2.ease.soft)

const running = new WeakMap()

function play(node, keyframes, options) {
  running.get(node)?.cancel()
  if (UI2.reduced()) return

  const animation = node.animate(keyframes, options)

  running.set(node, animation)

  animation.finished
    .then(() => running.get(node) === animation && running.delete(node))
    .catch(() => {})
}

// Children travel with a spring, new ones pop in, and removed ones leave a copy that shrinks.
// from(node) can return the box a new child flies out of.
function flip(root, selector, change, { from, exits = true } = {}) {
  if (UI2.reduced() || !root.isConnected) return change()

  const view = root.getBoundingClientRect()
  const first = new Map()

  for (const node of root.querySelectorAll(selector)) {
    first.set(node, node.getBoundingClientRect())
    running.get(node)?.cancel()
  }

  change()

  const near = (box) => box.bottom > view.top - 300 && box.top < view.bottom + 300 + innerHeight
  let fresh = 0

  for (const node of root.querySelectorAll(selector)) {
    if (node.dataset.ghost !== undefined) continue

    const before = first.get(node)
    const after = node.getBoundingClientRect()

    first.delete(node)
    if (!near(after) && !(before && near(before))) continue
    if (!before) {
      const source = from?.(node)
      const x = source ? source.left - after.left : 0
      const y = source ? source.top - after.top : 0

      play(
        node,
        source
          ? [
              { transform: `translate(${x}px, ${y}px)`, opacity: 0.3 },
              { opacity: 1, offset: 0.25 },
              { transform: 'none', opacity: 1 },
            ]
          : [
              { transform: 'scale(0.7)', opacity: 0 },
              { opacity: 1, offset: 0.4 },
              { transform: 'none', opacity: 1 },
            ],
        {
          duration: source ? 620 : 460,
          delay: source ? 0 : Math.min(fresh * 22, 240),
          easing: springy(),
          fill: 'backwards',
        },
      )

      fresh += 1
      continue
    }

    const x = before.left - after.left
    const y = before.top - after.top

    if (Math.abs(x) + Math.abs(y) > 0.5)
      play(node, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
        duration: 560,
        easing: springy(),
      })
  }

  if (!exits) return

  const origin = root.getBoundingClientRect()

  for (const [node, box] of [...first].slice(0, 40)) {
    if (!near(box)) continue

    const ghost = node.cloneNode(true)

    ghost.dataset.ghost = ''
    ghost.setAttribute('aria-hidden', 'true')
    ghost.inert = true

    Object.assign(ghost.style, {
      position: 'absolute',
      left: `${box.left - origin.left + root.scrollLeft - root.clientLeft}px`,
      top: `${box.top - origin.top + root.scrollTop - root.clientTop}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: 0,
    })

    root.append(ghost)

    ghost
      .animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: 'scale(0.8)', opacity: 0 },
        ],
        { duration: 180, easing: UI2.ease.out, fill: 'forwards' },
      )
      .finished.finally(() => ghost.remove())
  }
}

// Puts nodes in this order and moves only what has to move, so focus stays.
function place(host, nodes) {
  const keep = new Set(nodes)

  for (const child of [...host.children])
    if (!keep.has(child) && child.dataset.ghost === undefined) child.remove()

  let cursor = host.firstElementChild

  for (const node of nodes) {
    while (cursor && cursor.dataset.ghost !== undefined) cursor = cursor.nextElementSibling

    if (cursor === node) cursor = cursor.nextElementSibling
    else host.insertBefore(node, cursor)
  }
}

function shake(node) {
  play(
    node,
    [0, -5, 5, -3, 3, -1, 0].map((x) => ({ translate: `${x}px 0` })),
    { duration: 380, easing: 'ease-out' },
  )
}

// Scrolls node into view. It goes to where the node will rest, because a travelling node is still on its way.
function reveal(node, { smooth = true, pad = 16 } = {}) {
  const scroller = node?.closest('.dc-board, .dc-list, .sh-scroll')

  if (!scroller) return

  const head = scroller.querySelector('.sticky-bar')?.offsetHeight || 0
  const view = scroller.getBoundingClientRect()
  const box = node.getBoundingClientRect()
  const top = box.top - new DOMMatrix(getComputedStyle(node).transform).m42 - view.top - head - pad
  const bottom = top + node.offsetHeight + head + pad * 2 - scroller.clientHeight
  const by = top < 0 ? top : Math.max(0, bottom)

  if (by) scroller.scrollBy({ top: by, behavior: smooth && !UI2.reduced() ? 'smooth' : 'auto' })
}

// Shows where a word already is.
function flash(node) {
  if (!node) return

  reveal(node)
  delete node.dataset.flash
  void node.offsetWidth
  node.dataset.flash = ''
  clearTimeout(node.flashTimer)
  node.flashTimer = setTimeout(() => delete node.dataset.flash, 1500)
}

/* ---------- add field ---------- */

// addField({ placeholder, look: 'omni' | 'input', onQuery(text), onAdd(words), onExisting(words), onDown })
// Enter adds, commas and pasted lines add many, Escape clears. Returns { el, input, clear, textBox }.
function addField({ placeholder, look = 'omni', onQuery, onAdd, onExisting, onDown }) {
  const hint = h('span.dc-enter', { 'aria-hidden': 'true' }, 'Add', UI2.kbd('↵'))
  const message = h('p.dc-message', { 'aria-live': 'polite', id: `dc-message-${look}` })
  const line = h('div.dc-message-line', { hidden: true }, message)

  const group =
    look === 'omni'
      ? h(
          'div.dc-omni',
          { onclick: () => group.input.focus() },
          icon('plus'),
          h('input', {
            type: 'text',
            placeholder,
            'aria-label': placeholder,
            autocomplete: 'off',
            spellcheck: 'false',
          }),
          hint,
        )
      : UI2.input({ icon: 'plus', placeholder, label: placeholder, end: hint })

  const input = group.querySelector('input')

  group.input = input
  input.setAttribute('aria-describedby', message.id)

  const el = h('div.dc-add', group, line)

  function say(text, tone = 'error') {
    if (text) {
      message.textContent = text
      message.dataset.tone = tone
    }

    if (text && tone === 'error') input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')

    void UI2.collapse(line, Boolean(text), { duration: 220 })
  }

  function typed() {
    const text = input.value.trim()

    hint.toggleAttribute('data-on', Boolean(text))

    const match = text && !isList(text) && find(text)

    if (text.length > MAX && !isList(text)) say(`${text.length} of ${MAX} characters`)
    else if (match)
      say(match === text ? 'Already in your dictionary' : `Already here as ${match}`, 'note')
    else say('')

    onQuery?.(isList(text) ? '' : text)
  }

  function clear() {
    input.value = ''
    typed()
  }

  function submit(text) {
    const result = add(text)

    if (result.error) {
      say(result.error)
      shake(group)
    } else {
      clear()
      onAdd?.(result.added)
    }
    if (result.existing.length) onExisting?.(result.existing)
  }

  input.addEventListener('input', typed)

  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      submit(input.value)
    } else if (event.key === 'Escape' && input.value) {
      event.stopPropagation()
      clear()
    } else if (event.key === 'ArrowDown' && onDown) {
      event.preventDefault()
      onDown()
    }
  })

  // A list adds at once. One word goes into the field, so it can still be changed.
  input.addEventListener('paste', (event) => {
    const text = event.clipboardData?.getData('text') || ''

    if (!isList(text) || parse(text).length < 2) return

    event.preventDefault()
    submit(text)
  })

  return {
    el,
    input,
    clear,
    say,
    textBox: () => {
      const box = input.getBoundingClientRect()

      return { left: box.left, top: box.top + box.height / 2 - 18 }
    },
  }
}

/* ---------- inline editor ---------- */

// Replaces label with an input until Enter or blur saves, or Escape cancels.
function edit(label, word, { onMove, onExisting, onDone }) {
  if (label.hidden) return

  const error = h('span.dc-edit-error', { role: 'alert', hidden: true })

  const input = h('input.dc-edit', {
    type: 'text',
    value: word,
    'aria-label': `Edit ${word}`,
    autocomplete: 'off',
    spellcheck: 'false',
  })

  const host = h('span.dc-editor', input, error)
  let open = true
  let saving = false

  function finish(result) {
    if (!open) return

    const focused = host.contains(document.activeElement)

    open = false
    label.hidden = false
    host.remove()
    onDone?.(result, focused)
  }

  function save(strict) {
    if (!open || saving) return

    // The store change can move the row, and a moved row blurs the input.
    saving = true

    const result = rename(word, input.value, onMove)

    saving = false
    if (!result.error) return finish(result.word)
    if (!strict) return finish(null)

    error.textContent = result.error
    error.hidden = false
    input.setAttribute('aria-invalid', 'true')
    shake(host)
    if (result.existing) onExisting?.(result.existing)
  }

  input.addEventListener('keydown', (event) => {
    event.stopPropagation()
    if (event.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      save(true)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      finish(null)
    }
  })

  input.addEventListener('input', () => {
    error.hidden = true
    input.removeAttribute('aria-invalid')
  })

  for (const name of ['click', 'dblclick', 'pointerdown'])
    host.addEventListener(name, (event) => event.stopPropagation())

  label.hidden = true
  label.after(host)
  input.focus({ preventScroll: true })
  input.select()
  // Blur is wired last: the focus moves above must not close the editor.
  input.addEventListener('blur', () => save(false))
}

/* ---------- small parts ---------- */

// "25 words", with what they cost in the tooltip.
function counter() {
  const number = h('span.num')
  const noun = h('span')
  const el = h('span.dc-count', { tabindex: '0' }, number, noun)

  UI2.tooltip(
    el,
    () => {
      const list = words()

      if (!list.length) return null

      const tokens = Math.round(JSON.stringify(list).length / 3.6)
      const price = UI2.model(store.get('cleanupModel'))?.priceIn
      const cost = price ? `, ${UI2.fmt.usd((tokens * price) / 1e6)}` : ''

      return `Sent with every cleanup: about ${UI2.fmt.int(tokens)} tokens${cost}`
    },
    { side: 'top', align: 'start' },
  )

  el.update = (count = words().length, total) => {
    UI2.countUp(number, count, { duration: 420 })
    noun.textContent = total ? ` of ${many(total)}` : ` word${count === 1 ? '' : 's'}`
  }

  return el
}

// The bar that replaces the normal controls while words are selected.
function selectionBar({ onAll, onCopy, onDelete, onClear }) {
  const count = h('span.dc-selected-count.num')
  const all = UI2.button({ label: 'Select all', variant: 'ghost', size: 'sm', onClick: onAll })

  const el = h(
    'div.dc-selected',
    { role: 'toolbar', 'aria-label': 'Selected words' },
    UI2.button({
      icon: 'x',
      variant: 'ghost',
      size: 'icon-sm',
      tooltip: 'Clear selection',
      onClick: onClear,
    }),
    count,
    all,
    h('span.dc-space'),
    UI2.button({ label: 'Copy', icon: 'copy', variant: 'outline', size: 'sm', onClick: onCopy }),
    UI2.button({
      label: 'Delete',
      icon: 'trash-2',
      variant: 'destructive',
      size: 'sm',
      onClick: onDelete,
    }),
  )

  el.update = (selected, total) => {
    count.textContent = `${UI2.fmt.int(selected)} selected`
    all.hidden = selected >= total
  }

  return el
}

// Wraps the letters of query inside word in a mark.
function marked(word, query) {
  const at = query ? plain(word).indexOf(plain(query)) : -1

  // Folding can change the length of a string. Then the word is shown without a mark.
  if (at < 0 || plain(word).length !== word.length) return [word]

  return [
    word.slice(0, at),
    h('mark.dc-match', word.slice(at, at + query.length)),
    word.slice(at + query.length),
  ]
}

// The before and after that explains the page while it is empty.
function example({ onAdd }) {
  const heard = h('mark.dc-heard', 'cloud code')
  const fixed = h('mark.dc-fixed', 'Claude Code')

  const row = (label, text, name) =>
    h('div.dc-demo-row', { class: name }, h('span.dc-demo-label', label), h('p', text))

  const rows = [
    row('Heard', ['open a ', heard, ' session in the repo'], 'dc-demo-raw'),
    row('Pasted', ['Open a ', fixed, ' session in the repo.'], 'dc-demo-clean'),
  ]

  const el = h(
    'div.dc-demo',
    h('div.dc-demo-card', rows),
    h('h3', 'Teach OpenYap your words'),
    h('p.dc-demo-text', 'Names, products and places keep the exact spelling you give them.'),
    onAdd &&
      UI2.button({
        label: 'Add Claude Code',
        icon: 'plus',
        variant: 'secondary',
        onClick: onAdd,
      }),
  )

  el.play = () => {
    UI2.stagger([...rows, ...[...el.children].slice(1)], { step: 90, max: 300 })
    if (UI2.reduced()) return

    for (const [node, delay] of [
      [heard, 260],
      [fixed, 620],
    ])
      node.animate([{ backgroundSize: '0% 100%' }, { backgroundSize: '100% 100%' }], {
        duration: 460,
        delay,
        easing: UI2.ease.out,
        fill: 'backwards',
      })
  }

  return el
}

// Without a cleanup model the words do nothing.
function notice(ctx) {
  const el = h(
    'div.alert.dc-notice',
    { role: 'status' },
    icon('info'),
    h('span.alert-description', 'Words are fixed during cleanup. No cleanup model is selected.'),
    UI2.button({
      label: 'Choose model',
      variant: 'outline',
      size: 'sm',
      onClick: () => ctx.navigate('cleanup'),
    }),
  )

  const paint = () => {
    el.hidden = Boolean(store.get('cleanupModel'))
  }

  paint()

  return { el, stop: store.on('cleanupModel', paint) }
}

// Keeps --dc-h at the height that fills the card below the title.
function fill(el, ctx) {
  const paint = () => el.style.setProperty('--dc-h', `${ctx.scroller.clientHeight - 28}px`)
  const observer = new ResizeObserver(paint)

  observer.observe(ctx.scroller)
  paint()

  return () => observer.disconnect()
}

/* ---------- the word count switch in the prototype bar, only while this page is open ---------- */

function sizeSwitch() {
  const row = document.querySelector('.pb .pb-row')

  if (!row) return () => {}

  row.querySelector('.dc-proto')?.remove()

  const group = h(
    'div.pb-group.dc-proto',
    { role: 'group', 'aria-label': 'Words' },
    h('span', 'Words'),
    Object.keys(D.sets).map((id) =>
      h(
        'button',
        {
          type: 'button',
          'data-value': id,
          onclick: (event) => {
            store.set('dictionary', D.sets[id]())
            event.currentTarget.blur()
          },
        },
        id,
      ),
    ),
  )

  const paint = () => {
    for (const button of group.querySelectorAll('button')) {
      const set = D.sets[button.dataset.value]()
      const all = words()

      button.setAttribute(
        'aria-pressed',
        String(set.length === all.length && set.every((word) => all.includes(word))),
      )
    }
  }

  row.insertBefore(group, row.querySelector('.pb-end'))
  paint()

  const stop = store.on('dictionary', paint)

  return () => {
    stop()
    group.remove()
  }
}

Object.assign(D, {
  words,
  fold,
  plain,
  find,
  many,
  sort,
  add,
  remove,
  rename,
  copy,
  flip,
  place,
  shake,
  flash,
  reveal,
  play,
  addField,
  edit,
  counter,
  selectionBar,
  marked,
  example,
  notice,
  fill,
  sizeSwitch,
})

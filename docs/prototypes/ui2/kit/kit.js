// Core: elements, icons, store, motion, formatting. Components are in components.js.
window.UI2 = window.UI2 || {}

const UI2 = window.UI2

UI2.data = UI2.data || {}

/* ---------- elements ---------- */

const svgNs = 'http://www.w3.org/2000/svg'

function append(node, child) {
  if (child === null || child === undefined || child === false || child === true) return
  if (Array.isArray(child)) child.forEach((item) => append(node, item))
  else node.append(child instanceof Node ? child : String(child))
}

// h('button.btn.wide', { onclick, class, style, dataset, html, 'aria-label': 'x' }, ...children)
UI2.h = function h(selector, props, ...children) {
  const [tag, ...classes] = selector.split('.')
  const node = document.createElement(tag || 'div')

  if (classes.length) node.className = classes.join(' ')
  if (props instanceof Node || typeof props === 'string' || Array.isArray(props)) {
    children.unshift(props)
    props = null
  }

  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue
    if (key === 'class') node.className = `${node.className} ${value}`.trim()
    else if (key === 'style' && typeof value === 'object') {
      for (const [name, item] of Object.entries(value))
        if (name.startsWith('--')) node.style.setProperty(name, item)
        else node.style[name] = item
    } else if (key === 'dataset') Object.assign(node.dataset, value)
    else if (key === 'html') node.innerHTML = value
    else if (key === 'ref') value(node)
    else if (key.startsWith('on') && typeof value === 'function')
      node.addEventListener(key.slice(2).toLowerCase(), value)
    else if (key in node && ['value', 'checked', 'disabled', 'indeterminate'].includes(key))
      node[key] = value
    else node.setAttribute(key, value === true ? '' : value)
  }

  append(node, children)

  return node
}

const h = UI2.h

// icon('history'), icon('check', { size: 12, class: 'x', strokeWidth: 2.5 })
UI2.icon = function icon(name, options = {}) {
  const svg = document.createElementNS(svgNs, 'svg')

  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', `icon ${options.class || ''}`.trim())
  svg.setAttribute('aria-hidden', 'true')
  if (options.size) svg.style.cssText = `width:${options.size}px;height:${options.size}px`
  if (options.strokeWidth) svg.style.strokeWidth = options.strokeWidth
  if (!UI2.icons[name]) console.warn(`UI2.icon: no icon "${name}"`)

  svg.innerHTML = UI2.icons[name] || UI2.icons['circle-help']

  return svg
}

// logo('openai') draws the lab or provider mark from data/logos.js in a 16 px box.
UI2.logo = function logo(id, options = {}) {
  const svg = UI2.data.logoFor ? UI2.data.logoFor(id) : null
  const node = h('span.logo', { class: options.class, html: svg || undefined })

  if (!svg) node.append(UI2.icon('box'))
  if (options.size) node.style.cssText = `width:${options.size}px;height:${options.size}px`

  return node
}

/* ---------- store ---------- */

const findModel = (id) => (UI2.data.models || []).find((model) => model.id === id)

const firstModel = (ids, test) =>
  ids.find(findModel) || ((UI2.data.models || []).find(test) || {}).id || null

const seeds = {
  theme: () => 'gradient',
  sttModel: (d) =>
    d.defaults?.sttModel ||
    firstModel(
      ['openai/gpt-4o-mini-transcribe', 'openai/whisper-1'],
      (m) => m.role === 'transcription',
    ),
  cleanupModel: (d) =>
    d.defaults?.cleanupModel ||
    firstModel(
      ['google/gemini-2.5-flash', 'openai/gpt-4o-mini'],
      (m) => m.role !== 'transcription',
    ),
  sttKey: (d) => d.keys?.[0]?.ref || null,
  cleanupKey: (d) => d.keys?.[0]?.ref || null,
  keys: (d) => d.keys || [],
  prompt: (d) => d.defaultPrompt || '',
  dictionary: (d) => d.dictionary || [],
  hotkeys: (d) => d.hotkeys || {},
  sound: (d) => d.defaultSound || 'felt',
  pauseMedia: (d) => d.pauseMedia ?? true,
  projectRules: (d) => d.projectRules || [],
}

const values = new Map()
const listeners = new Map()

UI2.store = {
  // Values are read on first use, so data files may load after the kit. Never mutate a value: set a new one.
  get(key) {
    if (!values.has(key))
      values.set(key, structuredClone(seeds[key] ? seeds[key](UI2.data) : UI2.data[key]))

    return values.get(key)
  },
  set(key, next) {
    const previous = UI2.store.get(key)
    const value = typeof next === 'function' ? next(previous) : next

    if (Object.is(value, previous)) return

    values.set(key, value)
    for (const listener of [...(listeners.get(key) || [])]) listener(value, previous)
  },
  // Returns a function that stops listening. A comma list listens to several keys.
  on(keys, listener) {
    const names = keys.split(',').map((key) => key.trim())

    for (const key of names) {
      if (!listeners.has(key)) listeners.set(key, new Set())

      listeners.get(key).add(listener)
    }

    return () => names.forEach((key) => listeners.get(key).delete(listener))
  },
}

UI2.model = findModel
UI2.key = (ref) => UI2.store.get('keys').find((key) => key.ref === ref)

/* ---------- pages ---------- */

UI2.pages = {}

UI2.definePage = (id, page) => {
  UI2.pages[id] = page
}

/* ---------- motion ---------- */

const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)')

UI2.reduced = () => reducedQuery.matches
UI2.ease = { out: 'cubic-bezier(0.16, 1, 0.3, 1)', soft: 'cubic-bezier(0.3, 1.25, 0.4, 1)' }

// element.animate that does nothing with reduced motion. Resolves when the animation ends.
UI2.animate = function animate(node, keyframes, options = {}) {
  if (UI2.reduced() || !node.animate) return Promise.resolve()

  const animation = node.animate(keyframes, { duration: 300, easing: UI2.ease.out, ...options })

  return animation.finished.catch(() => {})
}

// Rows fade and rise one after another. The last one starts before 240 ms.
UI2.stagger = function stagger(nodes, { step = 24, distance = 6, max = 240 } = {}) {
  const list = [...nodes]

  list.forEach((node, index) => {
    void UI2.animate(
      node,
      [
        { opacity: 0, transform: `translateY(${distance}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 280, delay: Math.min(index * step, max), fill: 'backwards' },
    )
  })
}

const counts = new WeakMap()

// countUp(el, 12840, { format: UI2.fmt.int }). A second call counts from the number on screen.
UI2.countUp = function countUp(node, to, { from, duration = 700, format = UI2.fmt.int } = {}) {
  const state = counts.get(node)

  if (state) cancelAnimationFrame(state.frame)

  const start = from ?? state?.value ?? 0

  if (UI2.reduced() || start === to) {
    counts.set(node, { value: to })
    node.textContent = format(to)

    return
  }

  const begin = performance.now()
  const next = { value: start, frame: 0 }

  counts.set(node, next)

  const tick = (now) => {
    const t = Math.min(1, Math.max(0, (now - begin) / duration))

    next.value = t === 1 ? to : start + (to - start) * (1 - (1 - t) ** 4)
    node.textContent = format(next.value)
    if (t < 1) next.frame = requestAnimationFrame(tick)
  }

  tick(begin)
}

// Runs change() and animates the height of node from before to after.
UI2.resize = function resize(node, change, { duration = 340 } = {}) {
  const before = node.getBoundingClientRect().height

  change()

  const after = node.getBoundingClientRect().height

  if (Math.abs(before - after) < 1) return Promise.resolve()

  const overflow = node.style.overflow

  node.style.overflow = 'clip'

  return UI2.animate(node, [{ height: `${before}px` }, { height: `${after}px` }], {
    duration,
  }).then(() => {
    node.style.overflow = overflow
  })
}

// Opens or closes a block. The node keeps `hidden` in step with open.
UI2.collapse = function collapse(node, open, { duration = 300 } = {}) {
  if (node.hidden === !open) return Promise.resolve()
  if (open) node.hidden = false

  const height = node.scrollHeight

  const shut = {
    height: '0px',
    opacity: 0,
    paddingTop: 0,
    paddingBottom: 0,
    marginTop: 0,
    marginBottom: 0,
  }

  const full = { height: `${height}px`, opacity: 1 }

  node.style.overflow = 'clip'

  return UI2.animate(node, open ? [shut, full] : [full, shut], { duration }).then(() => {
    node.style.overflow = ''
    if (!open) node.hidden = true
  })
}

// Replaces the content of host. dir 1 moves left (next), -1 moves right (previous), 0 only fades.
UI2.swap = function swap(host, content, dir = 0) {
  void UI2.resize(host, () => host.replaceChildren(content))

  return UI2.animate(
    content,
    [
      { opacity: 0, transform: `translateX(${dir * 18}px)`, filter: 'blur(4px)' },
      { opacity: 1, transform: 'none', filter: 'none' },
    ],
    { duration: 320 },
  )
}

// Moves children to their new places after change(). Children keep identity, or carry data-key.
UI2.flip = function flip(container, change, { selector = ':scope > *', duration = 380 } = {}) {
  const id = (node) => node.dataset.key || node
  const first = new Map()

  for (const node of container.querySelectorAll(selector))
    first.set(id(node), node.getBoundingClientRect())
  change()

  for (const node of container.querySelectorAll(selector)) {
    const before = first.get(id(node))
    const after = node.getBoundingClientRect()

    if (!before) {
      void UI2.animate(
        node,
        [
          { opacity: 0, scale: 0.97 },
          { opacity: 1, scale: 1 },
        ],
        { duration },
      )

      continue
    }

    const x = before.left - after.left
    const y = before.top - after.top

    if (Math.abs(x) + Math.abs(y) > 0.5)
      void UI2.animate(node, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
        duration,
      })
  }
}

/* ---------- formatting ---------- */

const number = (options) => new Intl.NumberFormat('en-US', options)
const int = number({ maximumFractionDigits: 0 })
const compact = number({ notation: 'compact', maximumFractionDigits: 1 })

const toDate = (value) =>
  typeof value === 'string' && value.length === 10 ? UI2.date.parse(value) : new Date(value)

UI2.fmt = {
  int: (value) => int.format(value),
  compact: (value) => compact.format(value),
  percent: (value) => `${Math.round(value * 100)}%`,
  // Same rule as formatCost in src/renderer/app/history/format.ts
  usd: (value) =>
    `$${value > 0 && value < 0.01 ? Number(value.toPrecision(2)).toString() : value.toFixed(2)}`,
  // 92 -> 1:32
  clock: (seconds) =>
    `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`,
  // 5400 -> 1h 30m
  duration: (seconds) => {
    const minutes = Math.round(seconds / 60)

    if (minutes < 1) return `${Math.round(seconds)}s`
    if (minutes < 60) return `${minutes}m`

    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  },
  date: (value) => toDate(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
  dateYear: (value) =>
    toDate(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
  time: (value) =>
    toDate(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
}

// Calendar days are 'YYYY-MM-DD' strings in local time. They compare with < and >.
const pad = (value) => String(value).padStart(2, '0')

UI2.date = {
  iso: (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
  parse: (iso) => {
    const [year, month, day] = iso.split('-').map(Number)

    return new Date(year, month - 1, day)
  },
  add: (iso, days) => {
    const date = UI2.date.parse(iso)

    date.setDate(date.getDate() + days)

    return UI2.date.iso(date)
  },
  addMonths: (iso, months) => {
    const date = UI2.date.parse(iso)
    const day = date.getDate()

    date.setDate(1)
    date.setMonth(date.getMonth() + months)
    date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()))

    return UI2.date.iso(date)
  },
  monthStart: (iso) => `${iso.slice(0, 7)}-01`,
  today: () => UI2.data.today || UI2.date.iso(new Date()),
  // '2026-11-25','2026-12-01' -> 'Nov 25 – Dec 1, 2026'
  range: (from, to) => {
    if (from === to) return UI2.fmt.dateYear(from)

    const start = from.slice(0, 4) === to.slice(0, 4) ? UI2.fmt.date(from) : UI2.fmt.dateYear(from)

    return `${start} – ${UI2.fmt.dateYear(to)}`
  },
}

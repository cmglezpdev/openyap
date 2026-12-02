// Components. Every function returns an element or a handle, and works with the keyboard.
const { h, icon } = UI2

const uid = (
  (next) => () =>
    `u${(next += 1)}`
)(0)

const content = (value) => (Array.isArray(value) ? value : [value])
const iconNode = (value) => (typeof value === 'string' ? icon(value) : value)

UI2.win = () => document.querySelector('.win')
UI2.layerRoot = () => document.querySelector('.win > .layer')

/* ---------- layers: one Escape and one outside click for everything that floats ---------- */

const layers = []

const focusables =
  'a[href],button:not(:disabled),input:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])'

function openLayer(layer) {
  layer.returnTo = layer.anchor || document.activeElement
  layers.push(layer)
  layer.anchor?.setAttribute('aria-expanded', 'true')
}

function closeLayer(layer, reason) {
  const index = layers.indexOf(layer)

  if (index < 0) return

  // Anything opened from inside this layer closes with it.
  for (const child of layers.slice(index + 1).reverse()) child.close(reason)
  layers.splice(layers.indexOf(layer), 1)
  layer.anchor?.setAttribute('aria-expanded', 'false')

  const inside =
    layer.el.contains(document.activeElement) || document.activeElement === document.body

  layer.el.dataset.closed = ''
  if (reason !== 'outside' && inside && layer.returnTo?.isConnected)
    layer.returnTo.focus({ preventScroll: true })

  setTimeout(() => layer.el.remove(), UI2.reduced() ? 0 : 130)
  layer.cleanup?.()
  layer.onClose?.(reason)
}

// Closes everything that floats. With keep, it stops at the layer that holds that element.
UI2.closeLayers = (keep) => {
  for (const layer of [...layers].reverse()) {
    if (keep && layer.el.contains(keep)) break

    layer.close('navigate')
  }

  hideTooltip()
}

UI2.hasLayers = () => layers.length > 0

document.addEventListener(
  'keydown',
  (event) => {
    if (document.activeElement?.closest?.('[data-capture-keys]')) return

    const top = layers.at(-1)

    if (!top) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      top.close('escape')
    } else if (event.key === 'Tab' && (top.modal || top.el.contains(document.activeElement))) {
      const list = [...top.el.querySelectorAll(focusables)].filter((node) => node.offsetParent)

      if (!list.length) return event.preventDefault()

      const edge = event.shiftKey ? list[0] : list.at(-1)

      if (
        document.activeElement === edge ||
        !top.el.contains(document.activeElement) ||
        (document.activeElement === top.el && event.shiftKey)
      ) {
        event.preventDefault()

        ;(event.shiftKey ? list.at(-1) : list[0]).focus()
      }
    }
  },
  true,
)

document.addEventListener(
  'pointerdown',
  (event) => {
    for (const layer of [...layers].reverse()) {
      if (layer.el.contains(event.target) || layer.anchor?.contains(event.target)) return
      if (layer.modal) return

      layer.close('outside')
    }
  },
  true,
)

// Puts a floating element next to its anchor, flips it when the other side has more room, and keeps it inside the window.
function place(
  el,
  anchor,
  { side = 'bottom', align = 'center', offset = 4, matchWidth, fit = true },
) {
  const root = UI2.layerRoot()
  const win = root.getBoundingClientRect()
  const box = (anchor.getBoundingClientRect ? anchor : anchor.el).getBoundingClientRect()

  const a = {
    left: box.left - win.left,
    top: box.top - win.top,
    right: box.right - win.left,
    bottom: box.bottom - win.top,
    width: box.width,
    height: box.height,
  }

  const margin = 8

  if (matchWidth) el.style.minWidth = `${a.width}px`

  el.style.maxHeight = ''

  const width = el.offsetWidth
  let height = el.offsetHeight

  const room = {
    top: a.top - offset - margin,
    bottom: win.height - a.bottom - offset - margin,
    left: a.left - offset - margin,
    right: win.width - a.right - offset - margin,
  }

  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }
  const vertical = side === 'top' || side === 'bottom'
  const need = vertical ? height : width

  if (room[side] < need && room[opposite[side]] > room[side]) side = opposite[side]
  if (fit) {
    const limit = vertical ? Math.max(120, room[side]) : win.height - margin * 2

    if (height > limit) {
      el.style.maxHeight = `${limit}px`
      height = limit
    }
  }

  const along = (start, size, own) =>
    align === 'start' ? start : align === 'end' ? start + size - own : start + (size - own) / 2

  const clamp = (value, max) => Math.max(margin, Math.min(value, max - margin))
  let x
  let y

  if (vertical) {
    x = clamp(along(a.left, a.width, width), win.width - width)
    y = side === 'bottom' ? a.bottom + offset : a.top - offset - height
    y = clamp(y, win.height - height)
  } else {
    x = side === 'right' ? a.right + offset : a.left - offset - width
    x = clamp(x, win.width - width)
    y = clamp(along(a.top, a.height, height), win.height - height)
  }

  const originX = vertical ? a.left + a.width / 2 - x : side === 'right' ? 0 : width
  const originY = vertical ? (side === 'bottom' ? 0 : height) : a.top + a.height / 2 - y

  el.style.left = `${x}px`
  el.style.top = `${y}px`
  el.style.setProperty('--transform-origin', `${originX}px ${originY}px`)
  el.style.setProperty('--arrow-x', `${Math.max(12, Math.min(originX, width - 12))}px`)
  el.dataset.side = side
}

function follow(el, anchor, options, onLost) {
  const update = () => {
    if (anchor.isConnected === false) return onLost?.()

    place(el, anchor, options)
  }

  const observer = new ResizeObserver(update)

  observer.observe(el)
  window.addEventListener('scroll', update, true)
  window.addEventListener('resize', update)
  update()

  return {
    update,
    stop() {
      observer.disconnect()
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    },
  }
}

/* ---------- popover ---------- */

// popover(anchor, node | (close) => node, { side, align, offset, matchWidth, pad, class, width, label, role, onClose })
// Calling it again with the same anchor closes it. Returns { el, close, update } or null.
UI2.popover = function popover(anchor, body, options = {}) {
  const open = layers.find((layer) => layer.anchor === anchor)

  if (open) {
    open.close('toggle')

    return null
  }

  hideTooltip()

  const el = h('div.popover.popup', {
    class: options.class,
    role: options.role || 'dialog',
    'aria-label': options.label,
    tabindex: '-1',
    style: options.width ? { width: `${options.width}px` } : undefined,
  })

  if (options.pad !== false) el.dataset.pad = ''

  const layer = {
    el,
    anchor,
    onClose: options.onClose,
    close: (reason = 'api') => closeLayer(layer, reason),
  }

  el.append(...content(typeof body === 'function' ? body(layer.close) : body))
  UI2.layerRoot().append(el)
  openLayer(layer)

  const position = follow(el, anchor, { align: 'center', ...options }, () => layer.close('lost'))

  layer.cleanup = position.stop

  ;(el.querySelector('[data-autofocus]') || el).focus({ preventScroll: true })

  return { el, close: layer.close, update: position.update }
}

/* ---------- tooltip ---------- */

let tip = null
let tipTimer = 0
let tipClosedAt = 0

function hideTooltip() {
  clearTimeout(tipTimer)
  if (!tip) return

  const node = tip.el

  tip.stop()
  tip = null
  tipClosedAt = performance.now()
  node.dataset.closed = ''
  setTimeout(() => node.remove(), UI2.reduced() ? 0 : 130)
}

function showTooltip(anchor, body, options) {
  hideTooltip()

  const value = typeof body === 'function' ? body() : body

  if (!value || anchor.getAttribute('aria-expanded') === 'true') return

  const el = h('div.tooltip.popup', { role: 'tooltip' }, ...content(value))

  UI2.layerRoot().append(el)

  const position = follow(
    el,
    anchor,
    { side: 'top', offset: 6, fit: false, ...options },
    hideTooltip,
  )

  tip = { el, anchor, stop: position.stop }
}

// tooltip(el, 'Text' | [nodes] | () => value, { side, align }). Returns el.
UI2.tooltip = function tooltip(anchor, body, options = {}) {
  const show = (delay) => {
    clearTimeout(tipTimer)

    tipTimer = setTimeout(() => {
      if (anchor.isConnected) showTooltip(anchor, body, options)
    }, delay)
  }

  anchor.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch')
      show(performance.now() - tipClosedAt < 200 ? 0 : (options.delay ?? 260))
  })

  anchor.addEventListener('pointerleave', hideTooltip)
  anchor.addEventListener('pointerdown', hideTooltip)

  anchor.addEventListener('focus', () => {
    if (anchor.matches(':focus-visible')) show(0)
  })

  anchor.addEventListener('blur', hideTooltip)

  return anchor
}

window.addEventListener('scroll', hideTooltip, true)

/* ---------- button and small parts ---------- */

// button({ label, icon, iconEnd, variant, size, onClick, tooltip, disabled, class, aria })
UI2.button = function button(options = {}) {
  const iconOnly = !options.label

  const node = h(
    'button.btn',
    {
      type: 'button',
      class: options.class,
      'data-variant': options.variant || 'default',
      'data-size': options.size || (iconOnly ? 'icon' : undefined),
      disabled: options.disabled,
      'aria-label': options.ariaLabel,
      onclick: options.onClick,
      ...options.attrs,
    },
    options.icon && iconNode(options.icon),
    options.label,
    options.iconEnd && iconNode(options.iconEnd),
  )

  if (options.tooltip) UI2.tooltip(node, options.tooltip, options.tooltipOptions)
  if (options.tooltip && iconOnly && !options.ariaLabel && typeof options.tooltip === 'string')
    node.setAttribute('aria-label', options.tooltip)

  return node
}

// copyButton(() => 'text')
UI2.copyButton = function copyButton(text, { label = 'Copy', size = 'icon-sm' } = {}) {
  let timer = 0

  const node = h(
    'button.btn.copy-btn',
    { type: 'button', 'data-variant': 'ghost', 'data-size': size, 'aria-label': label },
    icon('copy'),
    icon('check'),
  )

  node.addEventListener('click', () => {
    void navigator.clipboard?.writeText(typeof text === 'function' ? text() : text).catch(() => {})
    node.dataset.copied = ''
    clearTimeout(timer)
    timer = setTimeout(() => delete node.dataset.copied, 1500)
  })

  return node
}

// badge('Default', { variant: 'secondary', icon })
UI2.badge = (label, { variant = 'secondary', icon: mark, class: name } = {}) =>
  h('span.badge', { 'data-variant': variant, class: name }, mark && iconNode(mark), label)

// chip('Cursor', { icon, onRemove })
UI2.chip = (label, { icon: mark, onRemove } = {}) =>
  h(
    'span.badge',
    { 'data-variant': 'chip' },
    mark && iconNode(mark),
    label,
    UI2.button({
      icon: 'x',
      variant: 'ghost',
      size: 'icon-2xs',
      ariaLabel: `Remove ${label}`,
      onClick: onRemove,
    }),
  )

UI2.kbd = (...keys) =>
  keys.length === 1
    ? h('kbd.kbd', keys[0])
    : h(
        'span',
        { style: { display: 'inline-flex', gap: '4px' } },
        keys.map((key) => h('kbd.kbd', key)),
      )

UI2.skeleton = (width, height = 12) =>
  h('span.skeleton', {
    style: { width: typeof width === 'number' ? `${width}px` : width, height: `${height}px` },
  })

// empty({ icon, title, description, actions })
UI2.empty = ({ icon: mark = 'inbox', title, description, actions }) =>
  h(
    'div.empty',
    h(
      'div.empty-header',
      h('div.empty-media', iconNode(mark)),
      h('div.empty-title', title),
      description && h('div.empty-description', description),
    ),
    actions,
  )

// switch({ checked, label, onChange }). Set node.checked later.
UI2.switch = function toggleSwitch({ checked = false, label, onChange, disabled, id } = {}) {
  const node = h('button.switch', {
    type: 'button',
    role: 'switch',
    id,
    'aria-label': label,
    disabled,
  })

  return checkable(node, checked, onChange)
}

// checkbox({ checked: true | false | 'mixed', label, onChange })
UI2.checkbox = function checkbox({ checked = false, label, onChange, disabled, id } = {}) {
  const node = h(
    'button.checkbox',
    { type: 'button', role: 'checkbox', id, 'aria-label': label, disabled },
    icon('check'),
  )

  return checkable(node, checked, onChange)
}

function checkable(node, initial, onChange) {
  const write = (value) => {
    node.setAttribute('aria-checked', String(value))

    const mark = node.querySelector('.icon')

    if (mark) mark.innerHTML = UI2.icons[value === 'mixed' ? 'minus' : 'check']
  }

  Object.defineProperty(node, 'checked', {
    get: () =>
      node.getAttribute('aria-checked') === 'mixed'
        ? 'mixed'
        : node.getAttribute('aria-checked') === 'true',
    set: write,
  })

  write(initial)

  node.addEventListener('click', () => {
    const value = node.checked !== true

    write(value)
    onChange?.(value)
  })

  return node
}

// slider({ min, max, step, value, label, format, onInput, onChange })
UI2.slider = function slider({
  min = 0,
  max = 100,
  step = 1,
  value = min,
  label,
  format = String,
  onInput,
  onChange,
} = {}) {
  const node = h('input.slider', { type: 'range', min, max, step, 'aria-label': label })

  const paint = () => {
    node.style.setProperty('--fill', `${((node.value - min) / (max - min)) * 100}%`)
    node.setAttribute('aria-valuetext', format(Number(node.value)))
  }

  node.value = value
  paint()

  node.addEventListener('input', () => {
    paint()
    onInput?.(Number(node.value))
  })

  node.addEventListener('change', () => onChange?.(Number(node.value)))

  node.set = (next) => {
    node.value = next
    paint()
  }

  return node
}

// input({ value, placeholder, label, icon, end, onInput, onEnter, type }). Returns the element, with .input for the field.
UI2.input = function input(options = {}) {
  const field = h('input', {
    type: options.type || 'text',
    class: options.icon || options.end ? undefined : 'input',
    value: options.value ?? '',
    placeholder: options.placeholder,
    'aria-label': options.label,
    autocomplete: 'off',
    spellcheck: 'false',
    disabled: options.disabled,
    oninput: () => options.onInput?.(field.value),
    onkeydown: (event) => {
      if (event.key === 'Enter' && options.onEnter) options.onEnter(field.value, event)
    },
    ...options.attrs,
  })

  if (!options.icon && !options.end) {
    field.input = field

    return field
  }

  const group = h(
    'div.input-group',
    { onclick: () => field.focus() },
    options.icon && h('span.input-addon', iconNode(options.icon)),
    field,
    options.end && h('span.input-addon', content(options.end)),
  )

  group.input = field

  return group
}

UI2.textarea = (options = {}) => {
  const field = h('textarea.textarea', {
    value: options.value ?? '',
    placeholder: options.placeholder,
    'aria-label': options.label,
    rows: options.rows,
    spellcheck: 'false',
    oninput: () => options.onInput?.(field.value),
    ...options.attrs,
  })

  return field
}

/* ---------- sliding indicator, toggle group, tabs ---------- */

// glide(container, () => activeElement) keeps one highlight behind the active child. Call the result after a change.
UI2.glide = function glide(container, active, { class: name } = {}) {
  const mark = h('span.glide', { 'aria-hidden': 'true', class: name })

  container.prepend(mark)

  const update = () => {
    const node = active()

    if (!node || !node.offsetWidth) {
      delete mark.dataset.ready

      return
    }

    const x = node.offsetLeft
    const y = node.offsetTop

    mark.style.width = `${node.offsetWidth}px`
    mark.style.height = `${node.offsetHeight}px`
    mark.style.transform = `translate(${x}px, ${y}px)`
    if (node.dataset.tone) mark.dataset.tone = node.dataset.tone
    else delete mark.dataset.tone
    if (mark.dataset.ready === undefined)
      requestAnimationFrame(() => requestAnimationFrame(() => (mark.dataset.ready = '')))
  }

  new ResizeObserver(update).observe(container)
  update()

  return update
}

function roving(container, nodes, pick) {
  container.addEventListener('keydown', (event) => {
    const list = nodes()
    const index = list.indexOf(document.activeElement)

    if (index < 0) return

    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]

    const next = step
      ? (index + step + list.length) % list.length
      : { Home: 0, End: list.length - 1 }[event.key]

    if (next === undefined) return

    event.preventDefault()
    list[next].focus()
    pick(list[next])
  })
}

// toggleGroup({ items: [{ value, label, icon, tone }], value, onChange, variant: 'segmented' | 'outline', size: 'xs' | 'sm', label })
UI2.toggleGroup = function toggleGroup({
  items,
  value,
  onChange,
  variant = 'segmented',
  size,
  label,
  class: name,
}) {
  const node = h('div.toggle-group', {
    role: 'radiogroup',
    'aria-label': label,
    'data-variant': variant,
    'data-size': size,
    class: name,
  })

  const buttons = items.map((item) =>
    h(
      'button.toggle',
      {
        type: 'button',
        role: 'radio',
        'data-value': item.value,
        'data-tone': item.tone,
        'aria-label': item.ariaLabel,
        onclick: () => set(item.value, true),
      },
      item.icon && iconNode(item.icon),
      item.label,
    ),
  )

  let current = value
  let move = null

  function set(next, notify) {
    const changed = next !== current

    current = next

    for (const button of buttons) {
      const on = button.dataset.value === String(next)

      button.setAttribute('aria-checked', String(on))
      button.tabIndex = on ? 0 : -1
    }

    move?.()
    if (notify && changed) onChange?.(next)
  }

  node.append(...buttons)
  set(value)
  if (variant === 'segmented')
    move = UI2.glide(node, () => buttons.find((button) => button.dataset.value === String(current)))

  roving(
    node,
    () => buttons,
    (button) => button.click(),
  )

  node.set = (next) => set(next)

  return node
}

// tabs({ items: [{ value, label, icon, count }], value, onChange(value, dir), look: 'underline' | 'segmented', label })
// dir is 1 when the new tab is to the right, -1 to the left. Pass it to UI2.swap.
UI2.tabs = function tabs({ items, value, onChange, look = 'underline', label, class: name }) {
  const node = h('div.tabs', {
    role: 'tablist',
    'aria-label': label,
    'data-look': look,
    class: name,
  })

  const buttons = items.map((item) =>
    h(
      'button.tab',
      {
        type: 'button',
        role: 'tab',
        'data-value': item.value,
        onclick: () => set(item.value, true),
      },
      item.icon && iconNode(item.icon),
      item.label,
      item.count !== undefined && h('span.tab-count', String(item.count)),
    ),
  )

  let current = value
  let move = null
  const indexOf = (target) => items.findIndex((item) => item.value === target)

  function set(next, notify) {
    const dir = Math.sign(indexOf(next) - indexOf(current))

    current = next

    for (const button of buttons) {
      const on = button.dataset.value === String(next)

      button.setAttribute('aria-selected', String(on))
      button.tabIndex = on ? 0 : -1
    }

    move?.()
    if (notify && dir) onChange?.(next, dir)
  }

  node.append(...buttons)
  set(value)
  move = UI2.glide(node, () => buttons.find((button) => button.dataset.value === String(current)))

  roving(
    node,
    () => buttons,
    (button) => button.click(),
  )

  node.set = (next) => set(next)

  return node
}

/* ---------- option lists: menu, select, command ---------- */

// Arrow keys, Home, End, Enter and typing over a list of .option nodes. The focus stays on owner.
function listNavigation(owner, list, { onPick, typeahead = true } = {}) {
  let active = null
  let typed = ''
  let typedAt = 0
  const options = () => [...list.querySelectorAll('.option:not([aria-disabled="true"])')]

  const set = (node, scroll = true) => {
    active?.removeAttribute('data-active')
    active = node || null
    if (!active) return owner.removeAttribute('aria-activedescendant')

    active.id ||= uid()
    active.dataset.active = ''
    owner.setAttribute('aria-activedescendant', active.id)
    if (scroll) active.scrollIntoView({ block: 'nearest' })
  }

  list.addEventListener('pointermove', (event) => {
    const node = event.target.closest('.option')

    if (node && node !== active && node.getAttribute('aria-disabled') !== 'true') set(node, false)
  })

  list.addEventListener('click', (event) => {
    const node = event.target.closest('.option')

    if (node && node.getAttribute('aria-disabled') !== 'true') onPick(node)
  })

  owner.addEventListener('keydown', (event) => {
    const all = options()
    const index = all.indexOf(active)
    const last = all.length - 1

    const moves = {
      ArrowDown: index < 0 ? 0 : Math.min(index + 1, last),
      ArrowUp: index < 0 ? last : Math.max(index - 1, 0),
      ...(typeahead ? { Home: 0, End: last } : {}),
    }

    if (event.key in moves) {
      event.preventDefault()
      set(all[moves[event.key]])
    } else if (event.key === 'Enter' || (typeahead && event.key === ' ')) {
      event.preventDefault()
      if (active) onPick(active)
    } else if (typeahead && event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
      event.preventDefault()
      event.stopPropagation()
      typed = performance.now() - typedAt < 600 ? typed + event.key : event.key
      typedAt = performance.now()

      const match = all.find((node) =>
        node.textContent.trim().toLowerCase().startsWith(typed.toLowerCase()),
      )

      if (match) set(match)
    }
  })

  return { set, options, active: () => active }
}

// menu(anchor, items | () => items, options). Items:
// { label, icon, hint, description, onSelect, variant: 'destructive', disabled, checked, keepOpen } | '-' | { heading }
// checked true or false makes a checkbox item, which keeps the menu open.
UI2.menu = function menu(anchor, items, options = {}) {
  const read = () => (typeof items === 'function' ? items() : items)
  let handle = null
  let nav = null

  const build = () =>
    read().map((item, index) => {
      if (item === '-') return h('div.menu-separator', { role: 'separator' })
      if (item.heading) return h('div.menu-label', item.heading)

      const check = typeof item.checked === 'boolean'

      return h(
        'div.option',
        {
          role: check ? 'menuitemcheckbox' : 'menuitem',
          'aria-checked': check ? String(item.checked) : undefined,
          'aria-disabled': item.disabled ? 'true' : undefined,
          'data-variant': item.variant,
          'data-index': String(index),
        },
        check && h('span.check-box-mark', icon('check')),
        item.icon && iconNode(item.icon),
        item.description
          ? h('span.option-body', item.label, h('span.option-description', item.description))
          : h('span.option-body.truncate', item.label),
        item.hint !== undefined && h('span.option-hint', item.hint),
      )
    })

  const pick = (node) => {
    const item = read()[Number(node.dataset.index)]
    const stay = item.keepOpen ?? typeof item.checked === 'boolean'

    if (!stay) handle.close('select')

    item.onSelect?.()

    if (stay) {
      read().forEach((next, index) => {
        const row = handle.el.querySelector(`[data-index="${index}"]`)

        if (row && typeof next.checked === 'boolean')
          row.setAttribute('aria-checked', String(next.checked))
      })
    }
  }

  handle = UI2.popover(anchor, build(), {
    align: 'start',
    role: 'menu',
    pad: false,
    class: 'menu',
    ...options,
  })

  if (!handle) return null

  nav = listNavigation(handle.el, handle.el, { onPick: pick })
  if (anchor.matches?.(':focus-visible')) nav.set(nav.options()[0])

  return handle
}

// select({ options: [{ value, label, icon, logo, hint, description, disabled, group }], value, onChange, label, placeholder, searchable, size, width, align })
// Returns the trigger. node.value reads, node.set(value) and node.setOptions(list) write.
UI2.select = function select(config) {
  let options = config.options
  let value = config.value
  const shown = h('span.select-value')

  const node = h(
    'button.select',
    {
      type: 'button',
      role: 'combobox',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false',
      'data-size': config.size,
      class: config.class,
      disabled: config.disabled,
      style: config.width
        ? { width: typeof config.width === 'number' ? `${config.width}px` : config.width }
        : undefined,
    },
    shown,
    icon('chevrons-up-down', { class: 'select-chevron' }),
  )

  const mark = (option) =>
    option.logo
      ? UI2.logo(option.logo)
      : option.icon && iconNode(typeof option.icon === 'function' ? option.icon() : option.icon)

  const paint = (animate) => {
    const option = options.find((item) => item.value === value)

    shown.replaceChildren()

    if (option) {
      const art = mark(option)

      if (art) shown.append(art.isConnected ? art.cloneNode(true) : art)

      shown.append(h('span.truncate', option.label))
      delete shown.dataset.placeholder
    } else {
      shown.append(h('span.truncate', config.placeholder || 'Choose'))
      shown.dataset.placeholder = ''
    }

    node.setAttribute('aria-label', [config.label, option?.label].filter(Boolean).join(': '))
    if (animate)
      void UI2.animate(
        shown,
        [
          { opacity: 0, transform: 'translateY(3px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220 },
      )
  }

  const pick = (next) => {
    const changed = next !== value

    value = next
    paint(changed)
    if (changed) config.onChange?.(next)
  }

  const row = (option) => {
    const art = mark(option)

    return h(
      'div.option',
      {
        role: 'option',
        'data-value': String(options.indexOf(option)),
        'aria-selected': String(option.value === value),
        'aria-disabled': option.disabled ? 'true' : undefined,
      },
      art,
      option.description
        ? h(
            'span.option-body',
            h('span.truncate', { style: { display: 'block' } }, option.label),
            h('span.option-description', option.description),
          )
        : h('span.option-body.truncate', option.label),
      option.hint !== undefined && h('span.option-hint', option.hint),
      icon('check', { class: 'option-check' }),
    )
  }

  function open() {
    if (config.searchable) {
      const list = UI2.command({
        items: options.map((option) => ({
          ...option,
          value: option.value,
          selected: option.value === value,
        })),
        placeholder: config.searchPlaceholder || 'Search',
        onSelect: (item) => {
          handle.close('select')
          pick(item.value)
        },
      })

      const handle = UI2.popover(node, list.el, {
        align: config.align || 'start',
        matchWidth: true,
        pad: false,
        width: config.popoverWidth,
        label: config.label,
      })

      return
    }

    const groups = []
    let last = null

    for (const option of options) {
      if (option.group && option.group !== last) groups.push(h('div.menu-label', option.group))

      last = option.group
      groups.push(row(option))
    }

    const handle = UI2.popover(node, groups, {
      align: config.align || 'start',
      matchWidth: true,
      pad: false,
      class: 'listbox',
      role: 'listbox',
      label: config.label,
      width: config.popoverWidth,
    })

    if (!handle) return

    const nav = listNavigation(handle.el, handle.el, {
      onPick: (picked) => {
        handle.close('select')
        pick(options[Number(picked.dataset.value)].value)
      },
    })

    const selected = handle.el.querySelector('[aria-selected="true"]')

    nav.set(selected || nav.options()[0])
  }

  node.addEventListener('click', open)

  node.addEventListener('keydown', (event) => {
    if (
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      node.getAttribute('aria-expanded') !== 'true'
    ) {
      event.preventDefault()
      open()
    }
  })

  Object.defineProperty(node, 'value', {
    get: () => value,
    set(next) {
      node.set(next)
    },
  })

  node.set = (next) => {
    const changed = next !== value

    value = next
    paint(changed)
  }

  node.setOptions = (next) => {
    options = next
    paint()
  }

  paint()

  return node
}

// command({ items, placeholder, onSelect(item), multiple, empty, render(item), maxHeight, search }) -> { el, input, setItems, focus }
// item: { value, label, icon, logo, hint, description, keywords, group, selected, disabled }
// With multiple, rows have check boxes: set item.selected in onSelect and call setItems.
UI2.command = function command(config) {
  let items = config.items

  const input = h('input', {
    type: 'text',
    placeholder: config.placeholder || 'Search',
    role: 'combobox',
    'aria-expanded': 'true',
    'aria-label': config.placeholder || 'Search',
    autocomplete: 'off',
    spellcheck: 'false',
    'data-autofocus': true,
  })

  const list = h('div.command-list', {
    role: 'listbox',
    'aria-multiselectable': config.multiple ? 'true' : undefined,
  })

  if (config.maxHeight) list.style.maxHeight = `${config.maxHeight}px`

  const el = h('div.command', h('div.command-search', icon('search'), input, config.search), list)

  const nav = listNavigation(input, list, {
    typeahead: false,
    onPick: (node) => config.onSelect?.(items[Number(node.dataset.value)]),
  })

  function matches(item, words) {
    const text = [item.label, item.description, item.keywords, item.value, item.group]
      .flat()
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return words.every((word) => text.includes(word))
  }

  function paint(keepActive) {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const activeValue = keepActive ? nav.active()?.dataset.value : null
    const rows = []
    let last = null

    items.forEach((item, index) => {
      if (!matches(item, words)) return
      if (item.group && item.group !== last) rows.push(h('div.menu-label', item.group))

      last = item.group

      const node = h('div.option', {
        role: 'option',
        'data-value': String(index),
        'aria-selected': String(Boolean(item.selected)),
        'aria-disabled': item.disabled ? 'true' : undefined,
      })

      if (config.multiple) node.append(h('span.check-box-mark', icon('check')))
      if (config.render) node.append(...content(config.render(item)))
      else {
        const art = item.logo
          ? UI2.logo(item.logo)
          : item.icon && iconNode(typeof item.icon === 'function' ? item.icon() : item.icon)

        if (art) node.append(art)

        node.append(
          item.description
            ? h(
                'span.option-body',
                h('span.truncate', { style: { display: 'block' } }, highlight(item.label, words)),
                h('span.option-description.truncate', item.description),
              )
            : h('span.option-body.truncate', highlight(item.label, words)),
        )

        if (item.hint !== undefined) node.append(h('span.option-hint', item.hint))
      }
      if (!config.multiple) node.append(icon('check', { class: 'option-check' }))

      rows.push(node)
    })

    if (!rows.length) rows.push(h('div.command-empty', config.empty || 'No results'))

    list.replaceChildren(...rows)

    const next =
      (activeValue && list.querySelector(`[data-value="${activeValue}"]`)) ||
      (!words.length && !config.multiple && list.querySelector('[aria-selected="true"]')) ||
      nav.options()[0]

    nav.set(next, !keepActive)
  }

  input.addEventListener('input', () => paint())
  paint()

  return {
    el,
    input,
    list,
    focus: () => input.focus({ preventScroll: true }),
    setItems: (next) => {
      items = next

      const top = list.scrollTop

      paint(true)
      list.scrollTop = top
    },
  }
}

// highlight('Whisper Large', ['lar']) underlines the matching part.
function highlight(text, words) {
  const word = words.find((item) => text.toLowerCase().includes(item))

  if (!word) return text

  const at = text.toLowerCase().indexOf(word)

  return [
    text.slice(0, at),
    h('mark.match', text.slice(at, at + word.length)),
    text.slice(at + word.length),
  ]
}

UI2.highlight = highlight

/* ---------- dialog and toast ---------- */

// dialog({ title, description, body, footer: (close) => [buttons], size: 'sm' | 'md' | 'lg' | 'xl', onClose, frame, label, class })
// frame: true gives an empty dialog without padding or a close button.
UI2.dialog = function dialog(options) {
  hideTooltip()

  const titleId = uid()

  const panel = h('div.dialog.popup', {
    role: options.alert ? 'alertdialog' : 'dialog',
    'aria-modal': 'true',
    'aria-label': options.label,
    'aria-labelledby': options.title ? titleId : undefined,
    'data-size': options.size || 'sm',
    class: options.class,
    tabindex: '-1',
  })

  const el = h('div.overlay', panel)

  const layer = {
    el,
    modal: true,
    onClose: options.onClose,
    close: (reason = 'api') => {
      panel.dataset.closed = ''
      closeLayer(layer, reason)
    },
  }

  const body = typeof options.body === 'function' ? options.body(layer.close) : options.body

  if (options.frame) panel.append(...content(body))
  else {
    panel.append(
      ...[
        options.title &&
          h(
            'div.dialog-header',
            h('h2.dialog-title', { id: titleId }, options.title),
            options.description && h('p.dialog-description', options.description),
          ),
        body && h('div.dialog-body', body),
        options.footer && h('div.dialog-footer', options.footer(layer.close)),
        !options.alert &&
          UI2.button({
            icon: 'x',
            variant: 'ghost',
            size: 'icon-sm',
            class: 'dialog-close',
            ariaLabel: 'Close',
            onClick: () => layer.close('button'),
          }),
      ].filter(Boolean),
    )
  }

  openLayer(layer)

  el.addEventListener('pointerdown', (event) => {
    if (event.target === el && !options.alert) layer.close('outside-dialog')
  })

  UI2.layerRoot().append(el)

  ;(panel.querySelector('[data-autofocus]') || panel).focus({ preventScroll: true })

  return { el: panel, close: layer.close }
}

// confirm({ title, description, action: 'Delete', destructive, onConfirm })
UI2.confirm = (options) =>
  UI2.dialog({
    alert: true,
    title: options.title,
    description: options.description,
    footer: (close) => [
      UI2.button({
        label: 'Cancel',
        variant: 'outline',
        onClick: () => close(),
        attrs: { 'data-autofocus': true },
      }),
      UI2.button({
        label: options.action || 'Continue',
        variant: options.destructive ? 'destructive' : 'default',
        onClick: () => {
          close()
          options.onConfirm?.()
        },
      }),
    ],
  })

// toast('Copied', { icon, type: 'error', action: { label, onClick }, duration })
UI2.toast = function toast(message, options = {}) {
  const root = document.querySelector('.win > .toasts')

  const close = () => {
    if (node.dataset.closed !== undefined) return

    node.dataset.closed = ''
    setTimeout(() => UI2.flip(root, () => node.remove()), UI2.reduced() ? 0 : 180)
  }

  const mark =
    options.icon ||
    (options.type === 'error' ? 'circle-alert' : options.type === 'success' ? 'circle-check' : null)

  const node = h(
    'div.toast',
    { role: 'status', 'data-type': options.type },
    mark && iconNode(mark),
    h('span', message),
    options.action &&
      UI2.button({
        label: options.action.label,
        variant: 'secondary',
        size: 'sm',
        onClick: () => {
          close()
          options.action.onClick?.()
        },
      }),
  )

  root.append(node)
  if (root.children.length > 3) root.firstElementChild.remove()

  setTimeout(close, options.duration || (options.action ? 5000 : 3000))

  return { close }
}

/* ---------- range calendar ---------- */

// rangeCalendar({ from, to, min, max, months: 1 | 2, weekStart: 1, onChange({ from, to }), onPreview({ from, to } | null) })
// Two months side by side, one when the window is narrower than 640 px. First click starts a range, second ends it.
// Returns an element with .set({ from, to }) and .value.
UI2.rangeCalendar = function rangeCalendar(config = {}) {
  const D = UI2.date
  const weekStart = config.weekStart ?? 1
  const max = config.max || D.today()
  const min = config.min || '1970-01-01'
  let range = { from: config.from || null, to: config.to || null }
  let anchor = null
  let hover = null
  let count = 0
  let month = null
  let focus = range.to || D.today()

  const months = h('div.cal-months')
  const node = h('div.cal', { role: 'group', 'aria-label': config.label || 'Date range' }, months)
  const wanted = () => config.months || ((UI2.win()?.clientWidth || 999) < 640 ? 1 : 2)

  const monthName = (iso) =>
    D.parse(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Date(2024, 0, 7 + weekStart + index).toLocaleDateString('en-US', { weekday: 'short' }),
  )

  function showMonthOf(iso, last = true) {
    month = D.addMonths(D.monthStart(iso), last ? 1 - count : 0)
  }

  const lastMonth = () => D.addMonths(month, count - 1)
  const visible = (iso) => iso >= month && iso < D.addMonths(month, count)

  function monthNode(start, index) {
    const offset = (D.parse(start).getDay() - weekStart + 7) % 7
    const days = new Date(D.parse(start).getFullYear(), D.parse(start).getMonth() + 1, 0).getDate()
    const grid = h('div.cal-grid', { role: 'grid', 'aria-label': monthName(start) })

    for (const name of weekdays)
      grid.append(
        h('div.cal-weekday', { role: 'columnheader', 'aria-label': name }, name.slice(0, 2)),
      )
    for (let i = 0; i < offset; i += 1) grid.append(h('div.cal-cell', { 'aria-hidden': 'true' }))

    for (let day = 1; day <= days; day += 1) {
      const iso = `${start.slice(0, 8)}${String(day).padStart(2, '0')}`

      grid.append(
        h(
          'div.cal-cell',
          {
            role: 'gridcell',
            'data-date': iso,
            'data-col': String((offset + day - 1) % 7),
            'data-first': day === 1,
            'data-last': day === days,
          },
          h(
            'button.cal-day',
            {
              type: 'button',
              tabindex: '-1',
              disabled: iso > max || iso < min,
              'data-today': iso === D.today(),
              'aria-label': D.parse(iso).toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              }),
            },
            String(day),
          ),
        ),
      )
    }

    const arrow = (step, name, label, off) =>
      UI2.button({
        icon: name,
        variant: 'ghost',
        size: 'icon-sm',
        ariaLabel: label,
        disabled: off,
        onClick: () => go(step),
      })

    return h(
      'div.cal-month',
      h(
        'div.cal-head',
        index === 0
          ? arrow(-1, 'chevron-left', 'Previous month', month <= D.monthStart(min))
          : h('span'),
        h('span', { 'aria-live': 'polite' }, monthName(start)),
        index === count - 1
          ? arrow(1, 'chevron-right', 'Next month', lastMonth() >= D.monthStart(max))
          : h('span'),
      ),
      grid,
    )
  }

  function render(dir = 0) {
    const refocus = node.contains(document.activeElement)
    const label = refocus ? document.activeElement.getAttribute('aria-label') : ''

    months.replaceChildren(
      ...Array.from({ length: count }, (_, index) => monthNode(D.addMonths(month, index), index)),
    )

    if (dir)
      for (const grid of months.querySelectorAll('.cal-grid'))
        void UI2.animate(
          grid,
          [
            { opacity: 0, transform: `translateX(${dir * 22}px)` },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 300 },
        )

    paint()

    if (refocus) {
      const arrow =
        /month$/.test(label) && months.querySelector(`[aria-label="${label}"]:not(:disabled)`)

      ;(arrow || dayButton(focus) || node).focus?.({ preventScroll: true })
    }
  }

  const dayButton = (iso) => months.querySelector(`[data-date="${iso}"] .cal-day:not(:disabled)`)

  function paint() {
    const previewing = Boolean(anchor)
    const other = anchor ? hover || anchor : null
    const low = anchor ? (anchor < other ? anchor : other) : range.from
    const high = anchor ? (anchor < other ? other : anchor) : range.to

    if (previewing) node.dataset.previewing = ''
    else delete node.dataset.previewing

    for (const cell of months.querySelectorAll('[data-date]')) {
      const iso = cell.dataset.date
      const inside = low && high && iso >= low && iso <= high

      const edge = !inside
        ? ''
        : low === high
          ? iso === low
            ? 'both'
            : ''
          : iso === low
            ? 'start'
            : iso === high
              ? 'end'
              : ''

      if (inside) cell.dataset.in = ''
      else delete cell.dataset.in
      if (edge) cell.dataset.edge = edge
      else delete cell.dataset.edge
      if (previewing && iso === other && iso !== anchor) cell.dataset.hover = ''
      else delete cell.dataset.hover

      cell.setAttribute('aria-selected', String(Boolean(inside)))
    }

    const reachable = dayButton(focus) || months.querySelector('.cal-day:not(:disabled)')

    for (const button of months.querySelectorAll('.cal-day'))
      button.tabIndex = button === reachable ? 0 : -1
    config.onPreview?.(previewing ? { from: low, to: high } : null)
  }

  function go(step) {
    month = D.addMonths(month, step)
    if (!visible(focus)) focus = D.addMonths(focus, step)

    render(step)
  }

  function pick(iso) {
    focus = iso

    if (!anchor) {
      anchor = iso
      hover = iso
      paint()

      return
    }

    range = anchor < iso ? { from: anchor, to: iso } : { from: iso, to: anchor }
    anchor = null
    hover = null
    paint()
    config.onChange?.({ ...range })
  }

  months.addEventListener('click', (event) => {
    const day = event.target.closest('.cal-day')

    if (day) pick(day.parentElement.dataset.date)
  })

  months.addEventListener('pointerover', (event) => {
    const iso = event.target.closest('[data-date]')?.dataset.date

    if (!anchor || !iso || iso > max || iso < min || iso === hover) return

    hover = iso
    paint()
  })

  months.addEventListener('keydown', (event) => {
    const day = event.target.closest('.cal-day')

    if (!day) return

    const iso = day.parentElement.dataset.date
    const column = Number(day.parentElement.dataset.col)

    const moves = {
      ArrowLeft: () => D.add(iso, -1),
      ArrowRight: () => D.add(iso, 1),
      ArrowUp: () => D.add(iso, -7),
      ArrowDown: () => D.add(iso, 7),
      Home: () => D.add(iso, -column),
      End: () => D.add(iso, 6 - column),
      PageUp: () => D.addMonths(iso, -1),
      PageDown: () => D.addMonths(iso, 1),
    }

    if (!moves[event.key]) return

    event.preventDefault()

    let next = moves[event.key]()

    if (next > max) next = max
    if (next < min) next = min

    focus = next
    if (anchor) hover = next
    if (visible(next)) paint()
    else {
      const back = next < month

      showMonthOf(next, !back)
      render(back ? -1 : 1)
    }

    dayButton(next)?.focus({ preventScroll: true })
  })

  const layout = () => {
    const next = wanted()

    if (next === count) return

    const end = count ? lastMonth() : D.monthStart(range.to || max)

    count = next
    showMonthOf(end)
    render()
  }

  layout()

  const observer = new ResizeObserver(() => (node.isConnected ? layout() : observer.disconnect()))

  requestAnimationFrame(() => UI2.win() && observer.observe(UI2.win()))

  Object.defineProperty(node, 'value', { get: () => ({ ...range }) })
  node.selecting = () => Boolean(anchor)

  node.set = (next) => {
    const moved = next.to && !visible(next.to)
    const dir = next.to && next.to < month ? -1 : 1

    range = { from: next.from || null, to: next.to || null }
    anchor = null
    hover = null
    if (next.to) focus = next.to
    if (moved) {
      showMonthOf(next.to)
      render(dir)
    } else paint()
  }

  return node
}

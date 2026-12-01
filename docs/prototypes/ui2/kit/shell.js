// The mock window, the four navigation layouts, and the prototype bar.
const { h, icon, store } = UI2

/* ---------- pages, rows and layouts ---------- */

const PAGES = {
  history: {
    group: 'work',
    label: 'History',
    icon: 'history',
    description: 'Your dictations, newest first.',
  },
  analytics: {
    group: 'work',
    label: 'Analytics',
    icon: 'chart-column',
    description: 'Words, time and cost of the requests from this Mac.',
  },
  dictionary: {
    group: 'work',
    label: 'Dictionary',
    icon: 'book-a',
    description: 'Names and words that the cleanup model must spell correctly.',
  },
  stt: {
    group: 'models',
    label: 'Speech to text',
    icon: 'audio-lines',
    description: 'The model that turns your voice into text.',
  },
  cleanup: {
    group: 'models',
    label: 'Cleanup',
    icon: 'wand-sparkles',
    description: 'The model and the prompt that edit your dictation.',
  },
  keys: {
    group: 'models',
    label: 'API keys',
    icon: 'key-round',
    description: 'Named keys for the providers you use. They stay on this Mac.',
  },
  appearance: {
    group: 'settings',
    label: 'Appearance',
    icon: 'palette',
    description: 'The background behind your workspace.',
  },
  hotkeys: {
    group: 'settings',
    label: 'Hotkeys',
    icon: 'keyboard',
    description: 'Start and stop a recording from any app.',
  },
  sound: {
    group: 'settings',
    label: 'Sound',
    icon: 'volume-2',
    description: 'What you hear when a recording starts and stops.',
  },
  projects: {
    group: 'settings',
    label: 'Projects',
    icon: 'folder',
    description: 'Rules that read the project name from a window title.',
  },
}

const groupOf = (page) => PAGES[page].group
const pagesOf = (group) => Object.keys(PAGES).filter((page) => groupOf(page) === group)
// Pages of these groups share one variant letter, so a letter is one design language.
const variantKey = (page) => (['models', 'settings'].includes(groupOf(page)) ? groupOf(page) : page)

// A row is a page, or opens a group of pages.
const ROWS = {
  ...Object.fromEntries(
    Object.entries(PAGES).map(([id, page]) => [
      id,
      { label: page.label, icon: page.icon, target: () => id, active: (current) => current === id },
    ]),
  ),
  models: {
    label: 'Models',
    icon: 'boxes',
    target: () => state.last.models,
    active: (current) => groupOf(current) === 'models',
  },
  settings: {
    label: 'Settings',
    icon: 'settings',
    target: () => LAYOUTS[state.nav].settingsTarget(),
    active: (current) => LAYOUTS[state.nav].settingsActive(current),
  },
}

const single = (page) => ({
  key: page,
  title: PAGES[page].label,
  description: PAGES[page].description,
  sections: [page],
})

const tabbed = (key, title, description, page, tabs) => {
  const tab = tabs.find((item) => item.pages.includes(page))

  return {
    key,
    title,
    description,
    tabs: tabs.map(({ value, label, icon: name }) => ({ value, label, icon: name })),
    tab: tab.value,
    open: (value) => navigate(tabs.find((item) => item.value === value).pages[0]),
    sections: tab.pages,
  }
}

const isWork = (page) => groupOf(page) === 'work'

const appGroups = [
  { label: 'App', rows: pagesOf('settings') },
  { label: 'Models', rows: pagesOf('models') },
]

// side: what the sidebar lists. screen(page): what the card shows. A modal layout shows pages outside work in a dialog.
const LAYOUTS = {
  1: {
    name: 'Grouped sidebar',
    note: 'One row per page, and Settings is one scrolling page. Nothing is hidden. The sidebar is the longest of the four.',
    side: () => ({
      groups: [
        { label: 'Workspace', rows: pagesOf('work') },
        { label: 'Models', rows: pagesOf('models') },
      ],
      bottom: ['settings'],
    }),
    settingsTarget: () => 'appearance',
    settingsActive: (page) => groupOf(page) === 'settings',
    screen: (page) =>
      groupOf(page) === 'settings'
        ? {
            key: 'settings',
            title: 'Settings',
            description: 'Appearance, hotkeys, sound and projects.',
            sections: pagesOf('settings'),
            focus: page,
          }
        : single(page),
  },
  2: {
    name: 'Tabs in the page',
    note: 'Five rows, with the parts of Models and Settings as tabs under the title. Short sidebar. You see the parts only after you enter.',
    side: () => ({ groups: [{ rows: [...pagesOf('work'), 'models'] }], bottom: ['settings'] }),
    settingsTarget: () => state.last.settings,
    settingsActive: (page) => groupOf(page) === 'settings',
    screen: (page) => {
      if (groupOf(page) === 'models')
        return tabbed(
          'models',
          'Models',
          'Speech to text, cleanup, and the keys they use.',
          page,
          pagesOf('models').map((id) => ({
            value: id,
            label: PAGES[id].label,
            icon: PAGES[id].icon,
            pages: [id],
          })),
        )
      if (groupOf(page) === 'settings')
        return tabbed('settings', 'Settings', 'How OpenYap looks, listens and sounds.', page, [
          {
            value: 'general',
            label: 'General',
            icon: 'sliders-horizontal',
            pages: ['appearance', 'sound'],
          },
          { value: 'hotkeys', label: 'Hotkeys', icon: 'keyboard', pages: ['hotkeys'] },
          { value: 'projects', label: 'Projects', icon: 'folder', pages: ['projects'] },
        ])

      return single(page)
    },
  },
  3: {
    name: 'Settings sidebar',
    note: 'Settings slides the sidebar to a second list that holds the models too. Every page gets full width. A model is two clicks away.',
    side: () => ({
      groups: [{ rows: pagesOf('work') }],
      bottom: ['settings'],
      second: { groups: appGroups },
    }),
    settingsTarget: () => state.last.config,
    settingsActive: () => false,
    screen: single,
  },
  4: {
    name: 'Settings dialog',
    note: 'Settings and models open over the page, and the sidebar shows the two models in use. You never lose your place. The dialog is narrower than a page.',
    side: () => ({
      groups: [{ rows: pagesOf('work') }],
      bottom: ['model:stt', 'model:cleanup', 'settings'],
    }),
    settingsTarget: () => state.last.config,
    settingsActive: () => false,
    screen: single,
    modal: true,
  },
}

/* ---------- state and URL hash ---------- */

const SIZES = {
  compact: [860, 620],
  default: [1120, 760],
  large: [1440, 900],
  full: [99999, 99999],
}

const THEMES = ['gradient', 'graphite', 'noise']

const state = {
  nav: '1',
  page: 'analytics',
  variants: {},
  size: 'default',
  pinned: true,
  collapsed: false,
  last: { work: 'history', models: 'stt', settings: 'appearance', config: 'appearance' },
}

function remember(page) {
  const group = groupOf(page)

  state.last[group] = page
  if (group !== 'work') state.last.config = page
}

function readHash() {
  const hash = new URLSearchParams(location.hash.slice(1))

  if (LAYOUTS[hash.get('nav')]) state.nav = hash.get('nav')
  if (PAGES[hash.get('page')]) state.page = hash.get('page')
  if (SIZES[hash.get('size')] || /^\d+x\d+$/.test(hash.get('size') || ''))
    state.size = hash.get('size')
  if (THEMES.includes(hash.get('theme'))) store.set('theme', hash.get('theme'))
  if (hash.has('side')) state.pinned = hash.get('side') !== '0'
  if (hash.has('bar')) state.collapsed = hash.get('bar') === '0'

  for (const [key, value] of hash) {
    if (!/^[ABC]$/.test(value)) continue

    state.variants[key] = value
  }

  remember(state.page)
}

function writeHash() {
  const hash = new URLSearchParams({ nav: state.nav, page: state.page, ...state.variants })

  hash.set('theme', store.get('theme'))
  hash.set('size', state.size)
  if (!state.pinned) hash.set('side', '0')
  if (state.collapsed) hash.set('bar', '0')

  history.replaceState(null, '', `#${hash}`)
}

const variantsOf = (page) => UI2.pages[page]?.variants || []

function variantOf(page) {
  const list = variantsOf(page)

  return list.find((item) => item.id === state.variants[variantKey(page)]) || list[0] || null
}

const letterOf = (page) => state.variants[variantKey(page)] || 'A'

function navigate(page) {
  if (!PAGES[page]) return

  state.page = page
  remember(page)
  render()
}

UI2.navigate = navigate

/* ---------- a title, optional tabs, and the page below. Used by the card and by the dialog ---------- */

function createSurface() {
  const title = h('h1')
  const description = h('p')
  const actions = h('div.sh-actions')
  const tabs = h('div.sh-tabs')
  const scroll = h('div.sh-scroll', { tabindex: '-1' })

  const el = h(
    'div.sh-surface',
    h('header.sh-head', h('div.sh-heading', title, description), actions),
    tabs,
    scroll,
  )

  const positions = new Map()
  let shown = null
  let cleanups = []

  scroll.addEventListener(
    'scroll',
    () => {
      for (const bar of scroll.querySelectorAll('.sticky-bar')) {
        if (scroll.scrollTop > 4) bar.dataset.scrolled = ''
        else delete bar.dataset.scrolled
      }
    },
    { passive: true },
  )

  function unmount() {
    for (const cleanup of cleanups) {
      try {
        cleanup()
      } catch (error) {
        console.error(error)
      }
    }

    cleanups = []
  }

  function mountPage(page, embedded, setActions) {
    const mount = h('div.sh-mount', { 'data-page': page })
    const variant = variantOf(page)

    if (!variant) {
      mount.append(
        UI2.empty({
          icon: PAGES[page].icon,
          title: `${PAGES[page].label} is not built yet`,
          description: h('span', 'Page id ', h('code.mono', page), `, variant ${letterOf(page)}`),
        }),
      )

      return mount
    }

    const ctx = {
      embedded,
      variant: variant.id,
      navigate,
      scroller: scroll,
      setActions: (...nodes) => setActions(nodes.filter(Boolean)),
    }

    try {
      const cleanup = variant.mount(mount, ctx)

      if (typeof cleanup === 'function') cleanups.push(cleanup)
    } catch (error) {
      console.error(`UI2 page ${page} ${variant.id} failed to mount`, error)

      mount.replaceChildren(
        h(
          'div.alert.sh-error',
          { role: 'alert', 'data-variant': 'destructive' },
          icon('circle-alert'),
          h('span', `Page ${page}, variant ${variant.id}: ${error.message}`),
          h('pre', error.stack || String(error)),
        ),
      )
    }

    return mount
  }

  function retitle(screen) {
    if (title.textContent === screen.title && description.textContent === screen.description) return

    title.textContent = screen.title
    description.textContent = screen.description

    void UI2.animate(
      title.parentElement,
      [
        { opacity: 0, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 300 },
    )
  }

  function setTabs(screen) {
    if (!screen.tabs) return tabs.replaceChildren()
    if (shown?.key === screen.key && tabs.firstChild) return tabs.firstChild.set(screen.tab)

    tabs.replaceChildren(
      UI2.tabs({
        label: screen.title,
        items: screen.tabs,
        value: screen.tab,
        onChange: screen.open,
      }),
    )

    void UI2.animate(
      tabs,
      [
        { opacity: 0, transform: 'translateY(-6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 360 },
    )
  }

  return {
    el,
    scroll,
    unmount,
    reset() {
      unmount()
      shown = null
    },
    show(screen) {
      const body = screen.sections.map((page) => `${page}:${letterOf(page)}`).join(' ')

      const next = {
        key: screen.key,
        tab: screen.tab,
        body,
        id: `${screen.key}/${screen.tab || ''}`,
      }

      if (shown?.id === next.id && shown.body === body) {
        if (screen.focus) jump(screen.focus)

        return
      }

      UI2.closeLayers(el)
      if (shown) positions.set(shown.id, scroll.scrollTop)

      unmount()
      retitle(screen)
      setTabs(screen)
      actions.replaceChildren()

      const embedded = screen.sections.length > 1
      const pad = h('div.sh-pad')
      const switching = shown?.key === screen.key && shown.tab !== screen.tab

      const direction = switching
        ? Math.sign(
            screen.tabs.findIndex((tab) => tab.value === screen.tab) -
              screen.tabs.findIndex((tab) => tab.value === shown.tab),
          )
        : 0

      const sameScreen = shown?.id === next.id
      const top = sameScreen ? scroll.scrollTop : positions.get(next.id) || 0

      scroll.replaceChildren(pad)

      for (const page of screen.sections) {
        if (!embedded) {
          pad.append(mountPage(page, false, (nodes) => actions.replaceChildren(...nodes)))
          continue
        }

        const own = h('div.sh-actions', { style: { padding: 0, minHeight: 0 } })

        const section = h(
          'section.sh-section',
          { 'data-section': page, 'aria-label': PAGES[page].label },
          h('div.sh-section-head', h('h2', PAGES[page].label), own),
        )

        pad.append(section)
        section.append(mountPage(page, true, (nodes) => own.replaceChildren(...nodes)))
      }

      shown = next
      scroll.scrollTop = top

      if (direction)
        void UI2.animate(
          pad,
          [
            { opacity: 0, transform: `translateX(${direction * 26}px)`, filter: 'blur(5px)' },
            { opacity: 1, transform: 'none', filter: 'none' },
          ],
          { duration: 360 },
        )
      else if (!UI2.reduced()) {
        pad.classList.add('page-enter')

        pad.addEventListener('animationend', (event) => {
          if (event.target === pad) pad.classList.remove('page-enter')
        })
      }
      if (screen.focus && !sameScreen) jump(screen.focus, true)
    },
  }

  function jump(page, instant) {
    const section = scroll.querySelector(`[data-section="${page}"]`)

    if (!section) return

    const first = section === scroll.querySelector('[data-section]')
    const top = first ? 0 : section.offsetTop - scroll.offsetTop - 4

    scroll.scrollTo({ top, behavior: instant || UI2.reduced() ? 'auto' : 'smooth' })
  }
}

/* ---------- sidebar ---------- */

const win = h('div.win', { 'data-theme': 'gradient' })
const card = createSurface()
const panels = h('div.sh-panels')

const side = h(
  'aside.sh-side',
  { id: 'ui2-sidebar' },
  h('nav', { 'aria-label': 'Main', style: { height: '100%' } }, panels),
)

let drawnNav = null
let peek = false
let peekTimer = 0
const gliders = []

function tabIcon(id, name, play) {
  return icon(name, { class: `tab-icon ${id} ${play ? 'play' : ''}` })
}

function rowNode(id) {
  if (id.startsWith('model:')) return modelRow(id.slice(6))

  const row = ROWS[id]

  const node = h(
    'button.sh-row.press',
    { type: 'button', 'data-row': id, onclick: () => navigate(row.target()) },
    tabIcon(id, row.icon, false),
    h('span', row.label),
  )

  if (id === 'settings')
    UI2.tooltip(node, () => ['Settings', UI2.kbd('⌘,')], { side: 'right', delay: 500 })

  return node
}

function modelRow(page) {
  const node = h('button.sh-row.sh-model.press', {
    type: 'button',
    'data-row': `model:${page}`,
    onclick: () => navigate(page),
  })

  node.paint = () => {
    const model = UI2.model(store.get(`${page}Model`))

    node.replaceChildren(
      model ? UI2.logo(model.logo || model.lab) : icon(PAGES[page].icon),
      h('span', h('b', model?.name || 'Choose a model'), h('small', PAGES[page].label)),
    )

    node.setAttribute('aria-label', `${PAGES[page].label}: ${model?.name || 'none'}`)
  }

  node.paint()
  UI2.tooltip(node, () => UI2.model(store.get(`${page}Model`))?.id, { side: 'right', delay: 500 })

  return node
}

function groupNodes(groups) {
  return groups.map((group) =>
    h(
      'div.sh-group',
      { role: 'group', 'aria-label': group.label },
      group.label && h('div.sh-label', group.label),
      group.rows.map(rowNode),
    ),
  )
}

function panelNode(spec, level) {
  const panel = h('div.sh-panel', { 'data-level': String(level) })

  if (level === 2) {
    panel.append(
      h(
        'button.sh-row.sh-back.press',
        {
          type: 'button',
          'data-row': 'back',
          style: { marginBottom: '10px' },
          onclick: () => navigate(state.last.work),
        },
        icon('arrow-left'),
        h('span', 'Back'),
      ),
    )
  }

  panel.append(h('div.sh-groups', groupNodes(spec.groups)))
  if (spec.bottom) panel.append(h('div.sh-bottom', spec.bottom.map(rowNode)))

  return panel
}

function drawSidebar() {
  const layout = LAYOUTS[state.nav]

  if (drawnNav !== state.nav) {
    const before = new Map()

    for (const node of panels.querySelectorAll(
      '.sh-panel:not([data-off]) :is([data-row], .glide[data-ready])',
    ))
      before.set(node.dataset.row || 'glide', node.getBoundingClientRect())
    const spec = layout.side()
    const list = [panelNode(spec, 1)]

    if (spec.second) list.push(panelNode(spec.second, 2))

    panels.replaceChildren(...list)
    gliders.length = 0
    for (const panel of list)
      gliders.push(UI2.glide(panel, () => panel.querySelector('[aria-current]')))
    drawnNav = state.nav
    paintSidebar(false)
    if (before.size) moveRows(before)
  } else paintSidebar(true)
}

// Rows that exist in both layouts travel to their new place. New rows fade in one after another.
function moveRows(before) {
  const fresh = []

  for (const node of panels.querySelectorAll('.sh-panel:not([data-off]) :is([data-row], .glide)')) {
    const old = before.get(node.dataset.row || 'glide')
    const now = node.getBoundingClientRect()

    if (!old) {
      if (node.dataset.row) fresh.push(node)

      continue
    }

    const y = old.top - now.top

    if (Math.abs(y) > 0.5 && node.dataset.row)
      void UI2.animate(node, [{ transform: `translateY(${y}px)` }, { transform: 'none' }], {
        duration: 460,
      })
    if (!node.dataset.row && now.width)
      void UI2.animate(
        node,
        [
          { transform: `translate(0px, ${old.top - panels.getBoundingClientRect().top}px)` },
          { transform: node.style.transform },
        ],
        { duration: 460 },
      )
  }

  for (const label of panels.querySelectorAll('.sh-panel:not([data-off]) .sh-label'))
    fresh.push(label)
  UI2.stagger(fresh, { step: 22, distance: 8 })
}

function paintSidebar(play) {
  const level = LAYOUTS[state.nav].side().second && !isWork(state.page) ? 2 : 1
  const inside = panels.contains(document.activeElement)

  for (const panel of panels.children) {
    const own = Number(panel.dataset.level)

    if (own === level) delete panel.dataset.off
    else panel.dataset.off = own < level ? 'left' : 'right'

    panel.inert = own !== level
  }

  const shown = LAYOUTS[state.nav].modal && !isWork(state.page) ? state.last.work : state.page

  for (const node of panels.querySelectorAll('[data-row]')) {
    const row = ROWS[node.dataset.row]

    if (!row) continue

    const active = row.active(shown)

    if (active === node.hasAttribute('aria-current')) continue
    if (active) node.setAttribute('aria-current', 'page')
    else node.removeAttribute('aria-current')

    node.firstElementChild.replaceWith(tabIcon(node.dataset.row, row.icon, active && play))
  }

  for (const update of gliders) update()
  if (inside && panels.querySelector('.sh-panel[inert]')?.contains(document.activeElement))
    panels.querySelector('.sh-panel:not([data-off]) [aria-current]')?.focus({ preventScroll: true })
}

function setMode() {
  win.dataset.pinned = String(state.pinned)
  win.dataset.mode = state.pinned ? 'pinned' : peek ? 'peek' : 'hidden'
  side.inert = !state.pinned && !peek
  trigger.setAttribute('aria-expanded', String(state.pinned))
  if (side.inert === false) for (const update of gliders) update()
}

function later(value, delay) {
  clearTimeout(peekTimer)

  peekTimer = setTimeout(() => {
    peek = value
    setMode()
  }, delay)
}

function leave() {
  if (!side.querySelector(':focus-visible')) later(false, 220)
}

function pin(value) {
  clearTimeout(peekTimer)
  peek = false
  state.pinned = value
  setMode()
  writeHash()
}

const trigger = UI2.button({
  icon: 'panel-left',
  variant: 'ghost',
  size: 'icon-sm',
  class: 'sh-trigger',
  ariaLabel: 'Sidebar',
  attrs: { 'aria-controls': 'ui2-sidebar' },
  onClick: () => pin(!state.pinned),
})

UI2.tooltip(trigger, () => [state.pinned ? 'Hide sidebar' : 'Pin sidebar', UI2.kbd('⌘B')], {
  side: 'bottom',
  align: 'start',
})

/* ---------- settings dialog of layout 4 ---------- */

let modal = null

function drawModal() {
  const open = LAYOUTS[state.nav].modal && !isWork(state.page)

  if (!open) {
    if (modal) modal.handle.close('switch')

    return
  }
  if (!modal) {
    const surface = createSurface()

    const nav = h(
      'nav.sh-modal-nav',
      { 'aria-label': 'Settings' },
      h('h2', 'Settings'),
      groupNodes(appGroups),
    )

    const own = { surface, nav }

    modal = own

    own.handle = UI2.dialog({
      frame: true,
      label: 'Settings',
      class: 'sh-modal',
      body: (close) => [
        nav,
        surface.el,
        UI2.button({
          icon: 'x',
          variant: 'ghost',
          size: 'icon-sm',
          class: 'dialog-close',
          ariaLabel: 'Close settings',
          onClick: () => close('button'),
        }),
      ],
      onClose: (reason) => {
        surface.unmount()
        modal = null
        if (reason === 'switch') return

        state.page = state.last.work
        render()
      },
    })

    own.glide = UI2.glide(nav, () => nav.querySelector('[aria-current]'))
  }

  for (const node of modal.nav.querySelectorAll('[data-row]')) {
    const active = node.dataset.row === state.page

    if (active === node.hasAttribute('aria-current')) continue
    if (active) node.setAttribute('aria-current', 'page')
    else node.removeAttribute('aria-current')

    node.firstElementChild.replaceWith(
      tabIcon(node.dataset.row, PAGES[node.dataset.row].icon, active),
    )
  }

  modal.glide()
  modal.surface.show(single(state.page))
}

/* ---------- prototype bar ---------- */

const bar = h('div.pb', { role: 'region', 'aria-label': 'Prototype controls' })
const barParts = {}

function segment(label, options, onPick) {
  const group = h('div.pb-group', { role: 'group', 'aria-label': label }, h('span', label))

  for (const [value, text, title] of options)
    group.append(
      h(
        'button',
        { type: 'button', 'data-value': value, title, onclick: () => onPick(value) },
        text,
      ),
    )

  group.mark = (value, enabled) => {
    for (const button of group.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.value === value))
      button.disabled = enabled ? !enabled.includes(button.dataset.value) : false
    }
  }

  return group
}

function setNav(nav) {
  state.nav = nav
  render()
}

function setVariant(letter) {
  if (!variantsOf(state.page).some((item) => item.id === letter) && variantsOf(state.page).length)
    return

  state.variants[variantKey(state.page)] = letter
  render()
}

function buildBar() {
  barParts.nav = segment(
    'Navigation',
    Object.entries(LAYOUTS).map(([id, layout]) => [id, id, layout.name]),
    setNav,
  )

  barParts.variant = segment(
    'Page',
    ['A', 'B', 'C'].map((id) => [id, id]),
    setVariant,
  )

  barParts.theme = segment(
    'Theme',
    THEMES.map((id) => [id, id]),
    (value) => store.set('theme', value),
  )

  barParts.size = segment(
    'Window',
    Object.keys(SIZES).map((id) => [id, id]),
    (value) => {
      state.size = value
      render()
    },
  )

  barParts.dims = h('span.pb-size')
  barParts.size.append(barParts.dims)
  barParts.summary = h('span.pb-summary')

  barParts.collapse = h('button', {
    type: 'button',
    class: 'pb-end',
    onclick: () => {
      state.collapsed = !state.collapsed
      render()
    },
  })

  barParts.navNote = h('p')
  barParts.pageNote = h('p')

  bar.append(
    h(
      'div.pb-row',
      h('span.pb-tag', 'PROTOTYPE'),
      barParts.summary,
      barParts.nav,
      barParts.variant,
      barParts.theme,
      barParts.size,
      barParts.collapse,
    ),
    h('div.pb-notes', barParts.navNote, barParts.pageNote),
  )
}

function drawBar() {
  const layout = LAYOUTS[state.nav]
  const variant = variantOf(state.page)
  const list = variantsOf(state.page)

  barParts.nav.mark(state.nav)

  barParts.variant.mark(
    variant?.id || letterOf(state.page),
    list.length ? list.map((item) => item.id) : undefined,
  )

  barParts.theme.mark(store.get('theme'))
  barParts.size.mark(state.size)
  barParts.navNote.replaceChildren(h('b', `${state.nav} ${layout.name}. `), layout.note)

  const scope =
    { models: 'Models', settings: 'Settings' }[groupOf(state.page)] || PAGES[state.page].label

  barParts.pageNote.replaceChildren(
    h('b', `${scope} ${variant?.id || letterOf(state.page)}${variant ? ` ${variant.name}` : ''}. `),
    variant?.note || 'Not built yet.',
  )

  for (const note of [barParts.navNote, barParts.pageNote]) note.title = note.textContent
  barParts.summary.textContent = `${state.nav} ${layout.name} / ${scope} ${variant?.id || letterOf(state.page)}`
  barParts.collapse.textContent = state.collapsed ? 'Show' : 'Hide'

  barParts.collapse.setAttribute(
    'aria-label',
    state.collapsed ? 'Show prototype controls' : 'Hide prototype controls',
  )

  if (state.collapsed) bar.dataset.collapsed = ''
  else delete bar.dataset.collapsed
}

/* ---------- window size ---------- */

let sizing = 0
let drawnSize = ''

function resizeWindow(animate) {
  const space = bar.offsetHeight + 12
  const [width, height] = SIZES[state.size] || state.size.split('x').map(Number)
  const w = Math.max(480, Math.min(width, innerWidth - 24))
  const tall = Math.max(420, Math.min(height, innerHeight - space - 24))
  const size = `${w}x${tall}`

  document.documentElement.style.setProperty('--pb-space', `${space}px`)
  if (size === drawnSize) return

  clearTimeout(sizing)
  if (animate && drawnSize) {
    win.dataset.sizing = ''
    sizing = setTimeout(() => delete win.dataset.sizing, 460)
  } else delete win.dataset.sizing

  drawnSize = size
  win.style.setProperty('--win-w', `${w}px`)
  win.style.setProperty('--win-h', `${tall}px`)
  barParts.dims.textContent = size
}

function resizeHandle() {
  const handle = h('div.sh-resize', { 'aria-hidden': 'true' })

  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    handle.setPointerCapture(event.pointerId)

    const start = { x: event.clientX, y: event.clientY, w: win.offsetWidth, h: win.offsetHeight }

    const move = (next) => {
      // The window is centred, so each pixel of the pointer is two pixels of size.
      const w = Math.round(Math.max(720, start.w + (next.clientX - start.x) * 2))
      const tall = Math.round(Math.max(480, start.h + (next.clientY - start.y) * 2))

      state.size = `${w}x${tall}`
      resizeWindow(false)
      barParts.size.mark(state.size)
    }

    handle.addEventListener('pointermove', move)

    handle.addEventListener(
      'pointerup',
      () => {
        handle.removeEventListener('pointermove', move)
        writeHash()
      },
      { once: true },
    )
  })

  return handle
}

/* ---------- keys and start ---------- */

function typing(target) {
  return Boolean(
    target.closest?.(
      'input:not([type="range"]),textarea,select,[contenteditable],[data-capture-keys],[role="menu"],[role="listbox"]',
    ),
  )
}

function onKey(event) {
  const command = event.metaKey || event.ctrlKey

  if (command && event.key.toLowerCase() === 'b') {
    event.preventDefault()
    pin(!state.pinned)

    return
  }
  if (command && event.key === ',') {
    event.preventDefault()
    navigate(ROWS.settings.target())

    return
  }
  if (event.defaultPrevented || typing(event.target)) return
  if (event.key === 'Escape') {
    if (!state.pinned && peek) {
      const inside = side.contains(document.activeElement)

      clearTimeout(peekTimer)
      peek = false
      setMode()
      if (inside) trigger.focus()
    } else if (LAYOUTS[state.nav].side().second && !isWork(state.page) && !UI2.hasLayers())
      navigate(state.last.work)

    return
  }
  if (command || event.altKey) return
  if (LAYOUTS[event.key]) setNav(event.key)
  else if (/^[abc]$/i.test(event.key)) setVariant(event.key.toUpperCase())
}

function render() {
  win.dataset.theme = store.get('theme')
  drawSidebar()

  const layout = LAYOUTS[state.nav]

  if (!layout.modal && modal) modal.handle.close('switch')

  card.show(layout.screen(layout.modal && !isWork(state.page) ? state.last.work : state.page))
  drawModal()
  drawBar()
  resizeWindow(true)
  writeHash()
}

// Draws the page again, for a page agent that changes its own variants at run time.
UI2.refresh = () => {
  card.reset()
  render()
}

UI2.start = () => {
  win.append(
    h('div.sh-lights', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    trigger,
    h('div.sh-edge', { onpointerenter: () => later(true, 60), onpointerleave: leave }),
    side,
    h('main.sh-card', card.el),
    h('div.layer'),
    h('div.toasts'),
    resizeHandle(),
  )

  side.addEventListener('pointerenter', () => {
    clearTimeout(peekTimer)

    if (!state.pinned) {
      peek = true
      setMode()
    }
  })

  side.addEventListener('pointerleave', leave)

  side.addEventListener('focusout', (event) => {
    if (!side.contains(event.relatedTarget)) later(false, 0)
  })

  buildBar()
  document.body.append(h('div.desk', win), bar)
  readHash()
  setMode()
  render()
  store.on('theme', render)

  store.on('sttModel, cleanupModel', () => {
    for (const row of panels.querySelectorAll('.sh-model')) row.paint()
  })

  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', () => resizeWindow())

  window.addEventListener('hashchange', () => {
    readHash()
    setMode()
    render()
  })
}

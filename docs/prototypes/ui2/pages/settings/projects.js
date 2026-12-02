const { h, icon, store } = UI2
const S = UI2.settings

// Puts nodes in order and moves only what is out of place, so a field keeps its focus and its caret.
function arrange(list, nodes) {
  const focused = document.activeElement

  for (const child of [...list.children]) if (!nodes.includes(child)) child.remove()

  nodes.forEach((node, index) => {
    if (list.children[index] !== node) list.insertBefore(node, list.children[index] || null)
  })

  if (focused?.isConnected && focused !== document.activeElement && list.contains(focused))
    focused.focus({ preventScroll: true })
}

/* ---------- A: rows that open in place ---------- */

function rowsPage(el) {
  const rows = new Map()
  const list = h('div.st-rules')

  const empty = h(
    'div',
    S.noRules(() => add()),
  )

  const addRow = h(
    'button.st-add',
    { type: 'button', onclick: () => add() },
    icon('plus'),
    'Add rule',
  )

  const box = h('div.items.st-list', list, addRow)
  const note = h('p.st-note', S.orderNote)

  const builtin = h(
    'p.st-note',
    'VS Code, Cursor and Terminal report their project without a rule.',
  )

  const notes = h('div.st-notes', note, builtin)

  let open = null

  function makeRow(id, rule) {
    const saved = S.saved()
    const app = h('span.st-rule-app')
    const pattern = h('span.st-rule-pattern')
    const slot = h('div.st-rule-edit', { hidden: true })

    const head = h(
      'button.st-rule-head',
      { type: 'button', 'aria-expanded': 'false', onclick: () => toggle(id) },
      h('span.st-rule-icon'),
      h('span.st-rule-text', h('span.st-rule-title', app, saved), pattern),
      icon('chevron-down', { class: 'st-rule-chevron' }),
    )

    const grip = S.grip('this rule')
    const el = h('div.st-rule', { 'data-key': id }, h('div.st-rule-bar', grip, head), slot)

    const row = {
      id,
      el,
      stored: Boolean(rule),
      paint(next) {
        row.bundleId = next.bundleId
        row.head.children[0].replaceChildren(S.appIcon(next.bundleId))
        app.textContent = next.bundleId ? S.app(next.bundleId).name : 'New rule'

        pattern.replaceChildren(
          next.pattern ? S.patternView(next.pattern) : 'Choose an app and write a pattern',
        )
      },
      head,
      grip,
      open(on) {
        head.setAttribute('aria-expanded', String(on))
        el.toggleAttribute('data-open', on)

        if (on) {
          const editor = S.ruleEditor({
            id,
            rule: S.rules.get(id),
            saved,
            onChange: (draft) => row.paint(draft),
          })

          row.editor = editor

          const done = UI2.button({
            label: 'Done',
            size: 'sm',
            variant: 'secondary',
            onClick: () => toggle(id),
          })

          const remove = UI2.button({
            label: 'Delete rule',
            icon: 'trash-2',
            size: 'sm',
            variant: 'ghost',
            onClick: () => {
              if (S.rules.get(id)) S.rules.remove(id)
              else discard(id)
            },
          })

          slot.replaceChildren(
            h('div.st-rule-panel', editor, h('div.st-rule-actions', remove, done)),
          )
        }

        return UI2.collapse(slot, on)
      },
    }

    el.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || open !== id || UI2.hasLayers()) return

      event.stopPropagation()
      toggle(id)
      head.focus()
    })

    row.paint(rule || { bundleId: '', pattern: '' })
    rows.set(id, row)

    return row
  }

  function discard(id) {
    const row = rows.get(id)

    open = null
    rows.delete(id)

    void UI2.collapse(row.el, false).then(() => {
      row.el.remove()
      paint()
    })
  }

  function toggle(id) {
    const row = rows.get(id)
    const on = open !== id
    const last = open && rows.get(open)

    open = on ? id : null

    if (last) {
      // A new rule that is not valid yet is dropped. A saved one keeps its last valid text.
      if (!S.rules.get(last.id)) discard(last.id)
      else {
        last.paint(S.rules.get(last.id))
        void last.open(false)
      }
    }
    if (on) {
      open = id
      void row.open(true)
    }
  }

  function add() {
    const id = S.rules.newId()

    makeRow(id, null)
    paint()
    toggle(id)
    void UI2.animate(rows.get(id).el, [{ opacity: 0 }, { opacity: 1 }])
    rows.get(id).el.querySelector('.st-appbutton').focus()
  }

  function paint(animated) {
    const stored = S.rules.list()
    const own = stored.map((rule) => S.rules.id(rule))

    const change = () => {
      for (const [id] of rows) if (!own.includes(id) && rows.get(id).stored) rows.delete(id)

      stored.forEach((rule, index) => {
        const id = own[index]
        const row = rows.get(id) || makeRow(id, rule)

        row.stored = true
        if (open !== id) row.paint(rule)

        row.grip.hidden = stored.filter((item) => item.bundleId === rule.bundleId).length < 2
        row.el.dataset.app = rule.bundleId
      })

      const drafts = [...rows.keys()].filter((id) => !own.includes(id))

      for (const id of drafts) rows.get(id).grip.hidden = true
      if (open && !rows.has(open)) open = null

      arrange(
        list,
        [...own, ...drafts].map((id) => rows.get(id).el),
      )

      const none = !rows.size

      box.hidden = none
      empty.hidden = !none

      note.hidden = !stored.some(
        (rule) => stored.filter((item) => item.bundleId === rule.bundleId).length > 1,
      )

      notes.hidden = none
      box.toggleAttribute('data-grips', !note.hidden)
    }

    if (animated) UI2.flip(list, change, { selector: ':scope > .st-rule' })
    else change()
  }

  // Dragging stays between the rules of one app.
  const moved = (node, from, to) => {
    const items = [...list.querySelectorAll('.st-rule')]
    const app = node.dataset.app
    const first = items.findIndex((item) => item.dataset.app === app)

    if (items[to]?.dataset.app !== app) return paint(true)
    if (S.rules.move(app, from - first, to - first))
      rows.get(node.dataset.key).head.querySelector('.st-saved').ping()
  }

  S.sortable(list, { item: '.st-rule', handle: '.st-grip', onMove: moved })
  el.append(empty, box, notes)
  paint()

  return store.on('projectRules', (next, before) => paint(next.length !== before.length || !open))
}

/* ---------- B: title bars ---------- */

const lights = () => h('span.st-lights', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))

const titleBar = (pattern) =>
  h(
    'span.st-titlebar',
    lights(),
    pattern ? S.patternView(pattern) : h('span.muted', 'Window title'),
  )

function ruleDialog(id, rule, bundleId) {
  const key = id || S.rules.newId()
  const saved = S.saved()
  const bar = h('div.st-dialog-bar')
  const paint = (pattern) => bar.replaceChildren(titleBar(pattern))

  const editor = S.ruleEditor({
    id: key,
    rule,
    saved,
    autofocus: Boolean(rule || bundleId),
    onChange: (draft) => paint(draft.pattern),
  })

  if (!rule && bundleId) {
    editor.draft.bundleId = bundleId
    editor.querySelector('.st-appbutton').set(bundleId)

    editor.querySelector('.st-editor-try input').placeholder =
      S.sampleTitle(bundleId) || 'Paste a window title'
  }

  paint(rule?.pattern || '')

  const { el } = UI2.dialog({
    title: rule ? 'Edit rule' : 'New rule',
    size: 'md',
    class: 'st-dialog',
    body: h('div.st-dialog-body', bar, editor),
    footer: (close) => [
      h(
        'span.st-dialog-left',
        rule
          ? UI2.button({
              label: 'Delete',
              icon: 'trash-2',
              variant: 'ghost',
              onClick: () => {
                close()
                S.rules.remove(key)
              },
            })
          : null,
        saved,
      ),
      UI2.button({ label: 'Done', onClick: () => close() }),
    ],
  })

  el.querySelector('.dialog-body').dataset.stScope = ''
}

function barsPage(el) {
  const cards = new Map()
  const grid = h('div.st-apps')

  const empty = h(
    'div',
    S.noRules(() => ruleDialog()),
  )

  const addCard = h(
    'button.st-addapp.press',
    { type: 'button', onclick: () => ruleDialog() },
    icon('plus'),
    'Add rule',
  )

  function makeCard(bundleId) {
    const list = h('div.st-bars')
    const note = h('p.st-note', S.orderNote)
    const app = S.app(bundleId)

    const card = h(
      'div.card.st-appcard',
      { 'data-size': 'sm', 'data-key': bundleId },
      h(
        'div.card-header.st-appcard-head',
        S.appIcon(bundleId),
        h(
          'div',
          { style: { minWidth: 0 } },
          h('div.card-title.truncate', app.name),
          app.known && h('div.st-bundle.truncate', bundleId),
        ),
        UI2.button({
          icon: 'plus',
          variant: 'ghost',
          size: 'icon-sm',
          ariaLabel: `Add a rule for ${app.name}`,
          tooltip: 'Add a rule',
          onClick: () => ruleDialog(null, null, bundleId),
        }),
      ),
      h('div.card-content.st-appcard-body', list, note),
    )

    const bars = new Map()

    const make = (id) => {
      const saved = S.saved()

      const face = h('button.st-bar.press', {
        type: 'button',
        'aria-label': 'Edit rule',
        onclick: () => ruleDialog(id, S.rules.get(id)),
      })

      const grip = S.grip('this rule')

      const node = h(
        'div.st-barrow',
        { 'data-key': id },
        grip,
        face,
        UI2.button({
          icon: 'trash-2',
          variant: 'ghost',
          size: 'icon-sm',
          ariaLabel: 'Delete rule',
          tooltip: 'Delete',
          onClick: () => S.rules.remove(id),
        }),
      )

      return { node, face, grip, saved }
    }

    const paint = (rules) => {
      const order = rules.map((rule) => S.rules.id(rule))

      for (const id of [...bars.keys()]) if (!order.includes(id)) bars.delete(id)

      rules.forEach((rule) => {
        const id = S.rules.id(rule)

        if (!bars.has(id)) bars.set(id, make(id))

        const bar = bars.get(id)

        if (bar.pattern !== rule.pattern) bar.face.replaceChildren(titleBar(rule.pattern))

        bar.pattern = rule.pattern
        bar.grip.hidden = rules.length < 2
      })

      UI2.flip(list, () =>
        arrange(
          list,
          order.map((id) => bars.get(id).node),
        ),
      )

      note.hidden = rules.length < 2
    }

    S.sortable(list, {
      item: '.st-barrow',
      handle: '.st-grip',
      onMove: (node, from, to) => S.rules.move(bundleId, from, to),
    })

    return { card, paint }
  }

  function paint() {
    const groups = S.rules.groups()

    UI2.flip(grid, () => {
      for (const id of [...cards.keys()])
        if (!groups.some((group) => group.bundleId === id)) cards.delete(id)

      for (const { bundleId, list } of groups) {
        if (!cards.has(bundleId)) cards.set(bundleId, makeCard(bundleId))

        cards.get(bundleId).paint(list)
      }

      arrange(grid, [...groups.map((group) => cards.get(group.bundleId).card), addCard])
      grid.hidden = !groups.length
      empty.hidden = Boolean(groups.length)
    })
  }

  el.append(empty, grid)
  paint()
  UI2.stagger(grid.children, { step: 40 })

  return store.on('projectRules', paint)
}

/* ---------- C: apps on the left, their patterns on the right ---------- */

function columnsPage(el, ctx) {
  const groups = new Map()
  const fields = h('div.st-fields')

  const add = UI2.button({
    label: 'Add app',
    icon: 'plus',
    variant: 'outline',
    size: 'sm',
    onClick: () => choose(add),
  })

  const foot = h('div.st-foot.st-foot-end', add)

  const empty = h(
    'div',
    S.noRules((event) => choose(event?.currentTarget || empty.querySelector('button')), 'Add app'),
  )

  const drafts = new Map()

  S.sectionLine(ctx, 'Rules that read the project name from a window title.')

  function choose(anchor) {
    S.pickApp(anchor, null, (bundleId) => {
      if (!drafts.has(bundleId)) drafts.set(bundleId, [])

      drafts.get(bundleId).push(S.rules.newId())
      paint()
      groups.get(bundleId).focusLast()
    })
  }

  function makeLine(id, bundleId, group) {
    const rule = S.rules.get(id)
    const error = h('p.field-error', { role: 'alert', hidden: true })
    let touched = Boolean(rule)

    const check = (value) => {
      const problem = S.patternError(value)

      error.textContent = problem ? `${S.rules.get(id) ? 'Not saved. ' : ''}${problem}` : ''
      input.invalid(Boolean(problem) && touched)
      void UI2.collapse(error, Boolean(problem) && touched, { duration: 180 })

      return !problem
    }

    const input = S.patternInput({
      value: rule?.pattern || '',
      label: `Window title pattern for ${S.app(bundleId).name}`,
      onInput: (value) => {
        if (value.includes('{project}')) touched = true
        if (!check(value)) return

        const now = S.rules.get(id)

        if (!now) {
          drafts.set(
            bundleId,
            drafts.get(bundleId).filter((item) => item !== id),
          )

          S.rules.add({ bundleId, pattern: value }, id)
        } else if (now.pattern !== value) S.rules.update(id, { pattern: value })
        else return

        group.saved.ping()
      },
      onBlur: () => {
        const now = S.rules.get(id)

        if (!now && !input.input.value) return
        if (S.patternError(input.input.value)) {
          touched = true
          check(input.input.value)
        }
      },
    })

    input.input.addEventListener('keydown', (event) => {
      const now = S.rules.get(id)

      if (event.key === 'Enter') input.input.blur()
      else if (event.key === 'Escape') {
        event.stopPropagation()
        if (!now) return drop()

        input.set(now.pattern)
        check(now.pattern)
        input.input.blur()
      }
    })

    const drop = () => {
      if (S.rules.get(id)) return S.rules.remove(id)

      drafts.set(
        bundleId,
        (drafts.get(bundleId) || []).filter((item) => item !== id),
      )

      if (!drafts.get(bundleId).length) drafts.delete(bundleId)

      paint()
    }

    const grip = S.grip('this rule')

    const node = h(
      'div.st-line',
      { 'data-key': id },
      grip,
      h('div.st-line-body', input, error),
      UI2.button({
        icon: 'trash-2',
        variant: 'ghost',
        size: 'icon-sm',
        ariaLabel: 'Delete rule',
        tooltip: 'Delete',
        onClick: drop,
      }),
    )

    return { node, grip, input }
  }

  function makeGroup(bundleId) {
    const app = S.app(bundleId)
    const saved = S.saved()
    const list = h('div.st-lines')
    const lines = new Map()
    const group = { saved }

    const more = UI2.button({
      label: 'Add pattern',
      icon: 'plus',
      variant: 'ghost',
      size: 'xs',
      onClick: () => {
        drafts.set(bundleId, [...(drafts.get(bundleId) || []), S.rules.newId()])
        paint()
        group.focusLast()
      },
    })

    const note = h('span.st-note', S.orderNote)

    group.el = S.field({
      title: [S.appIcon(bundleId), h('span.truncate', app.name)],
      line: app.known ? h('span.st-bundle', bundleId) : null,
      saved,
      control: [list, h('div.st-lines-foot', more, note)],
    })

    group.el.dataset.key = bundleId
    group.el.classList.add('st-field-app')
    group.focusLast = () => [...lines.values()].at(-1).input.input.focus()

    group.paint = (order, stored) => {
      for (const id of [...lines.keys()]) if (!order.includes(id)) lines.delete(id)

      for (const id of order) {
        if (!lines.has(id)) lines.set(id, makeLine(id, bundleId, group))

        const line = lines.get(id)
        const rule = S.rules.get(id)

        line.grip.hidden = stored < 2 || !rule
        if (rule && document.activeElement !== line.input.input) line.input.set(rule.pattern)
      }

      // A Map keeps its order, so focusLast finds the newest line.
      for (const id of order) {
        const line = lines.get(id)

        lines.delete(id)
        lines.set(id, line)
      }

      UI2.flip(list, () =>
        arrange(
          list,
          order.map((id) => lines.get(id).node),
        ),
      )

      note.hidden = stored < 2
      more.hidden = (drafts.get(bundleId) || []).length > 0
    }

    S.sortable(list, {
      item: '.st-line',
      handle: '.st-grip',
      onMove: (node, from, to) => {
        if (S.rules.move(bundleId, from, to)) saved.ping()
      },
    })

    return group
  }

  function paint() {
    const stored = S.rules.groups()

    const all = [
      ...stored.map((group) => ({
        bundleId: group.bundleId,
        own: group.list.map((rule) => S.rules.id(rule)),
      })),
      ...[...drafts.keys()]
        .filter((id) => drafts.get(id).length && !stored.some((group) => group.bundleId === id))
        .map((bundleId) => ({ bundleId, own: [] })),
    ]

    UI2.flip(fields, () => {
      for (const id of [...groups.keys()])
        if (!all.some((group) => group.bundleId === id)) groups.delete(id)

      for (const { bundleId, own } of all) {
        if (!groups.has(bundleId)) groups.set(bundleId, makeGroup(bundleId))

        groups.get(bundleId).paint([...own, ...(drafts.get(bundleId) || [])], own.length)
      }

      arrange(
        fields,
        all.map((group) => groups.get(group.bundleId).el),
      )

      fields.hidden = !all.length
      foot.hidden = !all.length
      empty.hidden = Boolean(all.length)
    })
  }

  el.append(empty, fields, foot)
  paint()

  return store.on('projectRules', paint)
}

UI2.definePage('projects', {
  variants: S.variants({ A: rowsPage, B: barsPage, C: columnsPage }),
})

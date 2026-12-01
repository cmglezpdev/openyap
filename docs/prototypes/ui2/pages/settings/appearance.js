const { h } = UI2
const S = UI2.settings

S.names = {
  A: {
    name: 'Rows',
    note: 'Grouped inset rows as in macOS System Settings, label left and control right. The fastest to scan and the shortest page. Previews stay small.',
  },
  B: {
    name: 'Tactile',
    note: 'You set things on pictures of them: window miniatures, a keyboard that lights up, sound pads, window title bars. The most fun and the clearest. The tallest page.',
  },
  C: {
    name: 'Two columns',
    note: 'Name and one line in the left third, controls on the right, no boxes, as in Linear and Vercel. Calm, and it grows well. It needs width to look its best.',
  },
}

S.variants = (mounts) =>
  Object.entries(mounts).map(([id, mount]) => ({
    id,
    ...S.names[id],
    mount(el, ctx) {
      el.dataset.st = id

      const stops = [S.states(), mount(el, ctx)].flat(3)

      return () => stops.forEach((stop) => stop?.())
    },
  }))

// A: one row of an inset list.
S.row = ({ title, line, control, saved, below }) =>
  h(
    'div.st-row',
    h(
      'div.st-row-main',
      h('div.st-row-text', h('div.st-row-title', title, saved), line && h('div.st-row-line', line)),
      control && h('div.st-row-control', control),
    ),
    below,
  )

// C: name and line on the left, control on the right. bare drops the left part.
S.field = ({ title, line, saved, control, bare }) =>
  bare
    ? h('div.st-field', { 'data-bare': '' }, h('div.st-field-control', control))
    : h(
        'div.st-field',
        h(
          'div.st-field-text',
          h('div.st-field-title', title, saved),
          line && h('p.st-field-line', line),
        ),
        h('div.st-field-control', control),
      )

// C, when the sections are on one page: the section name of the shell moves to the left third, with this line under it.
S.sectionLine = (ctx, text, ...extra) => {
  if (ctx.embedded) ctx.setActions(h('p.st-section-line', text), ...extra)
}

UI2.definePage('appearance', {
  variants: S.variants({
    A(el) {
      const saved = S.saved()
      const tiles = S.themeTiles('row', 'st-tile-row', { saved })

      el.append(h('div.items.st-list', S.row({ title: 'Theme', saved, control: tiles.el })))

      return tiles.stop
    },
    B(el) {
      const saved = S.saved()

      const place = (value) =>
        tiles.el.querySelector(`[data-value="${value}"] .st-tile-name`)?.firstChild.after(saved)

      const tiles = S.themeTiles('window', 'st-tile-window', { saved, onPick: place })

      el.append(tiles.el)

      return tiles.stop
    },
    C(el, ctx) {
      const saved = S.saved()
      const tiles = S.themeTiles('corner', 'st-tile-corner', { saved })

      S.sectionLine(ctx, 'The background behind your workspace.', saved)

      el.append(
        h(
          'div.st-fields',
          S.field({
            title: 'Theme',
            saved: ctx.embedded ? null : saved,
            control: tiles.el,
            bare: ctx.embedded,
          }),
        ),
      )

      return tiles.stop
    },
  }),
})

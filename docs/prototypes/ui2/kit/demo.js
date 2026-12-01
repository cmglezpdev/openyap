// Component gallery. Only in a build with --demo. The source doubles as a set of examples.
const { h, icon, store } = UI2

const block = (title, ...nodes) =>
  h(
    'section',
    { style: { marginBottom: '24px' } },
    h('h3', { class: 'muted', style: { fontSize: '12px', marginBottom: '8px' } }, title),
    h(
      'div',
      { style: { display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' } },
      nodes,
    ),
  )

function gallery(el, ctx) {
  const menuButton = UI2.button({ label: 'Columns', icon: 'columns-3', variant: 'outline' })
  const columns = { Model: true, Words: true, Cost: false }

  menuButton.addEventListener('click', () =>
    UI2.menu(
      menuButton,
      () => [
        { heading: 'Columns' },
        ...Object.keys(columns).map((name) => ({
          label: name,
          checked: columns[name],
          onSelect: () => (columns[name] = !columns[name]),
        })),
        '-',
        { label: 'Reset', icon: 'rotate-ccw', onSelect: () => UI2.toast('Columns reset') },
      ],
      { align: 'end' },
    ),
  )

  let range = { from: UI2.date.add(UI2.date.today(), -29), to: UI2.date.today() }
  const rangeLabel = h('span', UI2.date.range(range.from, range.to))

  const rangeButton = h(
    'button.btn',
    { type: 'button', 'data-variant': 'outline', id: 'demo-range' },
    icon('calendar-days'),
    rangeLabel,
  )

  rangeButton.addEventListener('click', () =>
    UI2.popover(
      rangeButton,
      () =>
        UI2.rangeCalendar({
          ...range,
          onChange: (next) => {
            range = next
            rangeLabel.textContent = UI2.date.range(next.from, next.to)
          },
        }),
      { align: 'start', label: 'Date range' },
    ),
  )

  const models = (UI2.data.models || []).map((model) => ({
    value: model.id,
    label: model.name,
    description: model.id,
    logo: model.logo,
    group: model.role,
  }))

  const picked = new Set()

  const modelsButton = UI2.button({
    label: 'Models',
    icon: 'boxes',
    variant: 'outline',
    attrs: { id: 'demo-models' },
  })

  modelsButton.addEventListener('click', () => {
    const read = () => models.map((model) => ({ ...model, selected: picked.has(model.value) }))

    const list = UI2.command({
      items: read(),
      multiple: true,
      placeholder: 'Search models',
      onSelect: (item) => {
        if (!picked.delete(item.value)) picked.add(item.value)

        list.setItems(read())
      },
    })

    UI2.popover(modelsButton, list.el, { pad: false, width: 320, align: 'start', label: 'Models' })
  })

  const count = h('span.num', {
    style: { fontSize: '28px', fontWeight: 600, letterSpacing: '-0.02em' },
  })

  UI2.countUp(count, 12840)

  const panel = h('div')

  const panelBody = (value) =>
    h(
      'p.muted',
      { style: { padding: '12px 0' } },
      value === 'b' ? 'A taller panel. '.repeat(40) : `Panel ${value}`,
    )

  panel.append(panelBody('a'))

  const error = h('button', { type: 'button' })

  ctx.setActions(rangeButton, menuButton)

  el.append(
    block(
      'Button',
      ...[
        'default',
        'outline',
        'secondary',
        'ghost',
        'destructive',
        'outline-destructive',
        'link',
      ].map((variant) => UI2.button({ label: variant, variant })),
      UI2.button({ label: 'Small', size: 'sm', variant: 'outline', icon: 'plus' }),
      UI2.button({ label: 'xs', size: 'xs', variant: 'secondary' }),
      UI2.button({
        icon: 'settings',
        variant: 'ghost',
        tooltip: 'Icon button',
        attrs: { id: 'demo-tip' },
      }),
      UI2.copyButton('text'),
    ),
    block(
      'Field',
      h(
        'div',
        { style: { width: '220px' } },
        UI2.input({ placeholder: 'Plain input', label: 'Plain' }),
      ),
      h(
        'div',
        { style: { width: '220px' } },
        UI2.input({
          icon: 'search',
          placeholder: 'With icon',
          label: 'Search',
          end: UI2.kbd('⌘F'),
        }),
      ),
      UI2.switch({ label: 'Switch', checked: true, onChange: () => {} }),
      h('label.label', UI2.checkbox({ label: 'Pause media', checked: true }), 'Pause media'),
      h('div', { style: { width: '160px' } }, UI2.slider({ label: 'Volume', value: 40 })),
    ),
    block('Textarea', UI2.textarea({ label: 'Prompt', value: store.get('prompt') })),
    block(
      'Select, command, calendar, menu',
      UI2.select({
        label: 'Speech to text',
        value: models[0]?.value,
        width: 240,
        options: models.slice(0, 6),
        attrs: {},
      }),
      UI2.select({
        label: 'Searchable',
        placeholder: 'Choose a model',
        width: 220,
        searchable: true,
        popoverWidth: 320,
        options: models,
      }),
      UI2.select({
        label: 'Sound',
        value: 'felt',
        size: 'sm',
        options: (UI2.data.sounds || []).map((sound) => ({ value: sound.id, label: sound.name })),
      }),
      modelsButton,
      UI2.button({
        label: 'Dialog',
        variant: 'secondary',
        onClick: () =>
          UI2.dialog({
            title: 'New API key',
            description: 'The key stays in the macOS Keychain.',
            size: 'md',
            body: h(
              'div.field',
              h('label.label', 'Name'),
              UI2.input({ label: 'Name', attrs: { 'data-autofocus': true } }),
            ),
            footer: (close) => [
              UI2.button({ label: 'Cancel', variant: 'outline', onClick: () => close() }),
              UI2.button({
                label: 'Save key',
                onClick: () => {
                  close()
                  UI2.toast('Key saved', { type: 'success' })
                },
              }),
            ],
          }),
      }),
      UI2.button({
        label: 'Confirm',
        variant: 'outline-destructive',
        onClick: () =>
          UI2.confirm({
            title: 'Delete this key?',
            description: 'Models that use it stop working.',
            action: 'Delete',
            destructive: true,
          }),
      }),
      UI2.button({
        label: 'Toast',
        variant: 'outline',
        onClick: () => UI2.toast('Word removed', { action: { label: 'Undo' } }),
      }),
    ),
    block(
      'Tabs and toggle group',
      UI2.toggleGroup({
        label: 'Metric',
        value: 'words',
        items: [
          { value: 'words', label: 'Words' },
          { value: 'cost', label: 'Cost' },
          { value: 'raw', label: 'Raw', tone: 'raw' },
        ],
      }),
      UI2.tabs({
        label: 'Segmented',
        look: 'segmented',
        value: 'a',
        items: [
          { value: 'a', label: 'All', count: 66 },
          { value: 'b', label: 'Fast' },
        ],
      }),
      h(
        'div',
        { style: { width: '100%' } },
        UI2.tabs({
          label: 'Underline',
          value: 'a',
          items: [
            { value: 'a', label: 'Overview', icon: 'chart-column' },
            { value: 'b', label: 'Requests', count: 702 },
            { value: 'c', label: 'Models' },
          ],
          onChange: (value, dir) => UI2.swap(panel, panelBody(value), dir),
        }),
        panel,
      ),
    ),
    block(
      'Badge, chip, kbd, alert, skeleton, count up',
      UI2.badge('Default', { variant: 'default' }),
      UI2.badge('Secondary', { icon: 'check' }),
      UI2.badge('Outline', { variant: 'outline' }),
      UI2.badge('Raw', { variant: 'raw' }),
      UI2.badge('Error', { variant: 'destructive' }),
      UI2.chip('Cursor', { onRemove: (event) => event.target.closest('.badge').remove() }),
      UI2.kbd('⌥', 'D'),
      UI2.skeleton(90),
      count,
    ),
    block(
      'Items',
      h(
        'div.items',
        { style: { width: '100%' } },
        (UI2.data.keys || []).slice(0, 2).map((key) =>
          h(
            'div.item',
            { 'data-interactive': '' },
            h('div.item-media', UI2.logo('vercel')),
            h(
              'div.item-content',
              h('div.item-title', key.name),
              h('div.item-description.mono', `••••${key.lastFour}`),
            ),
            h(
              'div.item-actions',
              UI2.badge('In use'),
              UI2.button({
                icon: 'ellipsis',
                variant: 'ghost',
                size: 'icon-sm',
                ariaLabel: 'Key actions',
              }),
            ),
          ),
        ),
      ),
    ),
    block(
      'Table',
      h(
        'div.table-wrap',
        { style: { width: '100%' } },
        h(
          'table.table',
          h(
            'thead',
            h(
              'tr',
              h(
                'th',
                { 'aria-sort': 'descending' },
                h('button.th-sort', { type: 'button' }, 'Time', icon('arrow-down')),
              ),
              h('th', 'Model'),
              h('th.num', 'Words'),
            ),
          ),
          h(
            'tbody',
            [1, 2, 3].map((row) =>
              h(
                'tr',
                { 'data-interactive': '' },
                h('td', `${row}:20 PM`),
                h('td', 'Whisper'),
                h('td.num', String(row * 41)),
              ),
            ),
          ),
        ),
      ),
    ),
    block('Inline calendar', UI2.rangeCalendar({ ...range })),
    error,
  )
}

UI2.definePage('analytics', {
  variants: [
    { id: 'A', name: 'Gallery', note: 'Every kit component.', mount: gallery },
    {
      id: 'B',
      name: 'Throws',
      note: 'A page that throws in mount.',
      mount: () => {
        throw new Error('mount failed on purpose')
      },
    },
  ],
})

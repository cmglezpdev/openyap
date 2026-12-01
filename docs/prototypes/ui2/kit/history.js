// A static stand-in for the shipped History page. It exists so that the navigation layouts have a home page.
const { h, icon } = UI2

const days = [
  {
    label: 'Today',
    entries: [
      {
        time: '4 minutes ago',
        exact: 'Tue, Dec 1, 2026, 5:26:08 PM',
        app: 'Cursor / openyap',
        words: 31,
        audio: 12,
        cost: 0.0011,
        clean:
          'Ayer terminé lo de la página de analítica y hoy voy a empezar con el diccionario, pero no sé si usar TanStack Table o hacerlo a mano.',
        raw: 'eh bueno ayer termine lo de la pagina de analitica y hoy voy a empezar con el diccionario pero no se si usar tan stack table o hacerlo a mano',
      },
      {
        time: '2:14 PM',
        exact: 'Tue, Dec 1, 2026, 2:14:51 PM',
        app: 'Slack',
        words: 29,
        audio: 11,
        cost: 0.0009,
        clean:
          'The pill gets stuck after I hold the Right Option key for about two seconds and then let go. It only happens on macOS when Spotify is playing.',
        raw: 'so the the pill gets stuck after i hold the right option key for like two seconds and then let go um it only happens on macos when spotify is playing',
      },
      {
        time: '9:03 AM',
        exact: 'Tue, Dec 1, 2026, 9:03:22 AM',
        app: 'Linear',
        words: 22,
        audio: 9,
        cost: 0.0008,
        clean:
          'Fix the key binding so a key added for Vercel Gateway cannot be used against another base URL, and add a test for it.',
        raw: 'fix the key binding so a key added for vercel gateway can not be used against another base url and add a test for it',
      },
    ],
  },
  {
    label: 'Yesterday',
    entries: [
      {
        time: '6:48 PM',
        exact: 'Mon, Nov 30, 2026, 6:48:10 PM',
        app: 'Mail',
        words: 33,
        audio: 13,
        cost: 0.0012,
        clean:
          'Hola Yadira, te escribo para confirmar la reunión del jueves a las 3 de la tarde. Si no te va bien, dime y la movemos al viernes por la mañana.',
        raw: 'hola yadira te escribo para confirmar la reunion del jueves a las tres de la tarde si no te va bien dime y la movemos al viernes por la manana',
      },
      {
        time: '11:20 AM',
        exact: 'Mon, Nov 30, 2026, 11:20:37 AM',
        app: 'Google Chrome',
        words: 26,
        audio: 10,
        cost: 0.001,
        clean:
          'Necesito que revises el pull request del dashboard, porque el build en Vercel falla con un error de TypeScript en el componente de la tabla.',
        raw: 'necesito que revises el pull request del dashboard porque el build en vercel falla con un error de typescript en el componente de la tabla',
      },
    ],
  },
]

const meta = (name, text) => h('span.hs-meta', icon(name), text)

function entryCard(entry) {
  const text = h('div.hs-text', entry.clean)

  const footer = h(
    'div.card-footer',
    meta('text', `${entry.words} words`),
    meta('audio-lines', UI2.fmt.clock(entry.audio)),
    meta('circle-dollar-sign', UI2.fmt.usd(entry.cost)),
    meta('app-window', entry.app),
    UI2.toggleGroup({
      label: 'Text version',
      size: 'xs',
      value: 'clean',
      items: [
        { value: 'clean', label: 'Clean' },
        { value: 'raw', label: 'Raw transcript', tone: 'raw' },
      ],
      onChange: (value) => {
        card.dataset.variant = value === 'raw' ? 'raw' : 'default'

        const next = h('div.hs-text.crossfade', entry[value])

        void UI2.resize(card, () => card.querySelector('.hs-text').replaceWith(next))
      },
    }),
  )

  const more = UI2.button({
    icon: 'ellipsis-vertical',
    variant: 'ghost',
    size: 'icon-sm',
    ariaLabel: 'Dictation actions',
  })

  more.addEventListener('click', () =>
    UI2.menu(
      more,
      [
        { label: 'Re-transcribe', icon: 'rotate-ccw' },
        { label: 'Reveal in Finder', icon: 'folder-open' },
        '-',
        {
          label: 'Delete',
          icon: 'trash-2',
          variant: 'destructive',
          onSelect: () => UI2.toast('Dictation deleted', { action: { label: 'Undo' } }),
        },
      ],
      { align: 'end' },
    ),
  )

  const card = h(
    'div.card',
    { 'data-size': 'sm', 'data-interactive': '' },
    h(
      'div.card-content',
      h('div.hs-top', h('time', entry.time), h('span.hs-exact.truncate', `· ${entry.exact}`)),
      h(
        'div.hs-actions',
        UI2.copyButton(() => entry.clean),
        more,
      ),
      text,
    ),
    footer,
  )

  return h('li.hs-item', card)
}

UI2.definePage('history', {
  variants: [
    {
      id: 'A',
      name: 'Shipped',
      note: 'A static copy of the History page in the app. It is not part of this round.',
      mount(el) {
        const filter = UI2.button({ label: 'Filter', icon: 'list-filter', variant: 'outline' })

        filter.addEventListener('click', () => {
          UI2.menu(
            filter,
            [
              { heading: 'Apps' },
              ...(UI2.data.apps
                ?.slice(0, 4)
                .map((app) => ({ label: app.appName, hint: String(app.count), checked: false })) ??
                []),
            ],
            { align: 'end' },
          )
        })

        el.append(
          h(
            'div.sticky-bar',
            h(
              'div.hs-bar',
              UI2.input({
                icon: 'search',
                placeholder: 'Search dictations',
                label: 'Search dictations',
                end: UI2.kbd('⌘F'),
              }),
              filter,
              UI2.button({ label: '18.4 MB', icon: 'hard-drive', variant: 'outline' }),
              UI2.button({ label: 'Clear all', icon: 'trash-2', variant: 'outline-destructive' }),
            ),
          ),
          ...days.flatMap((day) => [
            h('h2.hs-day', day.label),
            h('ul', day.entries.map(entryCard)),
          ]),
        )
      },
    },
  ],
})

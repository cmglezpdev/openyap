const { h, icon, store } = UI2
const S = UI2.settings

const mediaLine = 'Music and video stop while you record, then continue.'

function mediaSwitch(saved) {
  const node = UI2.switch({
    checked: store.get('pauseMedia'),
    label: 'Pause media while recording',
    onChange: (value) => {
      store.set('pauseMedia', value)
      saved.ping()
    },
  })

  node.stop = store.on('pauseMedia', (value) => (node.checked = value))

  return node
}

// Plays start then stop and drives the waves and the play mark of one sound.
function preview(id, waves, host) {
  for (const other of document.querySelectorAll('[data-st-playing]')) delete other.dataset.stPlaying

  void S.play(id, ['start', 'stop'], {
    onCue: (cue) => {
      host.dataset.stPlaying = cue
      waves[cue]?.play()
    },
    onEnd: () => delete host.dataset.stPlaying,
  })
}

const pick = (value, saved) => {
  if (value === store.get('sound')) return

  store.set('sound', value)
  saved?.ping()
}

UI2.definePage('sound', {
  variants: S.variants({
    /* A: every sound is a row, as the alert sounds of macOS. Picking one plays it. */
    A(el) {
      const saved = S.saved()
      const mediaSaved = S.saved()
      const media = mediaSwitch(mediaSaved)
      const players = new Map()

      const rows = S.sounds.map(({ id, name }) => {
        const waves = { start: S.wave(id, 'start'), stop: S.wave(id, 'stop') }

        const radio = h(
          'button.st-sound',
          { 'data-value': id, 'aria-label': name },
          S.check(),
          h('span.st-sound-name', name),
          h('span.st-waves', waves.start, waves.stop),
        )

        const row = h(
          'div.st-sound-row',
          radio,
          h(
            'button.btn.st-play',
            {
              type: 'button',
              'data-variant': 'ghost',
              'data-size': 'icon-sm',
              'aria-label': `Play ${name}`,
              onclick: () => (row.dataset.stPlaying ? S.stopSound() : players.get(id)()),
            },
            S.playIcon(),
          ),
        )

        players.set(id, () => preview(id, waves, row))

        return { row, radio }
      })

      const off = h(
        'button.st-sound',
        { 'data-value': 'off', 'aria-label': 'Off' },
        S.check(),
        h('span.st-sound-name', 'Off'),
      )

      const list = h(
        'div.items.st-list.st-sounds',
        ...rows.map((item) => item.row),
        h('div.st-sound-row', off),
      )

      const mark = new Map([
        ...rows.map((item) => [item.radio.dataset.value, item.radio]),
        ['off', off],
      ])

      S.radios(list, 'Recording sound', [...mark.values()], {
        value: store.get('sound'),
        onPick: (value) => {
          mark.get(value).querySelector('.st-sound-name').append(saved)
          pick(value, saved)
          if (value === 'off') S.stopSound()
          else players.get(value)()
        },
      })

      el.append(
        list,
        h(
          'div.items.st-list.st-gap',
          S.row({
            title: 'Pause media while recording',
            line: mediaLine,
            saved: mediaSaved,
            control: media,
          }),
        ),
      )

      return [media.stop, S.stopSound, store.on('sound', list.set)]
    },

    /* B: pads. Press one to hear it and keep it. */
    B(el) {
      const saved = S.saved()
      const mediaSaved = S.saved()
      const media = mediaSwitch(mediaSaved)
      const players = new Map()

      const pads = [...S.sounds, { id: 'off', name: 'Off' }].map(({ id, name }) => {
        const waves = id === 'off' ? {} : { start: S.wave(id, 'start') }

        const pad = h(
          'button.st-pad',
          { 'data-value': id, 'aria-label': name },
          h(
            'span.st-pad-face',
            id === 'off' ? icon('volume-x', { size: 20, strokeWidth: 1.75 }) : waves.start,
            S.check(),
          ),
          h('span.st-pad-name', name),
        )

        if (id !== 'off')
          players.set(id, () => {
            preview(id, { start: waves.start, stop: waves.start }, pad)

            void UI2.animate(
              pad.firstChild,
              [{ scale: 0.94 }, { scale: 1.03, offset: 0.5 }, { scale: 1 }],
              { duration: 420 },
            )
          })

        return pad
      })

      const list = h('div.st-pads', ...pads)
      const line = h('span.st-pads-line')

      const paint = () => {
        const id = store.get('sound')

        line.textContent =
          id === 'off'
            ? 'Recording starts and stops without a sound.'
            : `${S.soundName(id)} plays when a recording starts and when it stops.`
      }

      S.radios(list, 'Recording sound', pads, {
        value: store.get('sound'),
        onPick: (value) => {
          pick(value, saved)
          if (value === 'off') S.stopSound()
          else players.get(value)()
        },
      })

      list.move = UI2.glide(list, () => list.querySelector('[aria-checked="true"] .st-pad-face'), {
        class: 'st-ring',
      })

      paint()

      const mark = h('span.st-media-mark', { 'aria-hidden': 'true' }, icon('music'), icon('pause'))

      const paintMedia = () => mark.toggleAttribute('data-on', store.get('pauseMedia'))

      paintMedia()

      el.append(
        h('div.st-padwrap', list, h('p.st-pads-note', line, saved)),
        h(
          'label.card.st-media',
          { 'data-size': 'sm' },
          h(
            'div.card-content.st-media-in',
            mark,
            h(
              'div.st-row-text',
              h('div.st-row-title', 'Pause media while recording', mediaSaved),
              h('div.st-row-line', mediaLine),
            ),
            media,
          ),
        ),
      )

      UI2.stagger(pads, { step: 30 })

      return [
        media.stop,
        S.stopSound,
        store.on('pauseMedia', paintMedia),
        store.on('sound', (value) => {
          list.set(value)
          paint()
        }),
      ]
    },

    /* C: a select, and the two cues of the sound you can play apart. */
    C(el, ctx) {
      const saved = S.saved()
      const mediaSaved = S.saved()
      const media = mediaSwitch(mediaSaved)
      const cues = h('div.st-cues')
      const slot = h('div.st-cues-slot', cues)

      const select = UI2.select({
        label: 'Recording sound',
        width: 200,
        value: store.get('sound'),
        options: [
          ...S.sounds.map(({ id, name }) => ({
            value: id,
            label: name,
            icon: () => S.wave(id, 'start'),
          })),
          { value: 'off', label: 'Off', icon: () => S.wave('off', 'start') },
        ],
        onChange: (value) => {
          pick(value, saved)
          if (value === 'off') S.stopSound()
          else all()
        },
      })

      let parts = {}

      const all = () => preview(store.get('sound'), { start: parts.start, stop: parts.stop }, cues)

      const draw = (animated) => {
        const id = store.get('sound')

        if (id === 'off') return UI2.collapse(slot, false)

        parts = { start: S.wave(id, 'start'), stop: S.wave(id, 'stop') }

        cues.replaceChildren(
          ...['start', 'stop'].map((cue) =>
            h(
              'button.st-cue.press',
              {
                type: 'button',
                'data-cue': cue,
                'aria-label': `Play the ${cue} sound`,
                onclick: () =>
                  void S.play(id, [cue], {
                    onCue: () => {
                      cues.dataset.stPlaying = cue
                      parts[cue].play()
                    },
                    onEnd: () => delete cues.dataset.stPlaying,
                  }),
              },
              h(
                'span.st-cue-head',
                S.playIcon(),
                cue === 'start' ? 'Start' : 'Stop',
                h('span.st-cue-time.num', `${UI2.data.cues[id][cue].ms} ms`),
              ),
              parts[cue],
            ),
          ),
        )

        if (animated) UI2.stagger(cues.children, { step: 40, distance: 0 })

        return UI2.collapse(slot, true)
      }

      slot.hidden = store.get('sound') === 'off'
      draw()

      S.sectionLine(ctx, 'What you hear when a recording starts and stops.')

      el.append(
        h(
          'div.st-fields',
          S.field({
            title: 'Recording sound',
            line: 'Plays at the start and at the stop.',
            saved,
            control: [select, slot],
          }),
          S.field({
            title: 'Media',
            line: mediaLine,
            saved: mediaSaved,
            control: h('label.st-inline', media, h('span', 'Pause media while recording')),
          }),
        ),
      )

      return [
        media.stop,
        S.stopSound,
        store.on('sound', (value) => {
          select.set(value)
          draw(true)
        }),
      ]
    },
  }),
})

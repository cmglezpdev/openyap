// Shared by the settings pages: themes, shortcuts, sounds, project rules. Rules copied from src/shared/{hotkeys,project-rules}.ts.
const { h, icon, store } = UI2

const S = (UI2.settings = {})

/* ---------- prototype only ---------- */

// A second rule for one app, because order only matters between rules of the same app.
if (UI2.data.projectRules && UI2.data.projectRules.length === 3)
  UI2.data.projectRules.push({
    bundleId: 'com.google.Chrome',
    pattern: '{project} – Overview – Vercel - Google Chrome',
  })

UI2.data.accessibility = 'granted'

// Adds states to the prototype bar while a settings page is on screen.
let shown = 0
let group = null

S.states = () => {
  shown += 1

  if (!group) {
    const toggle = (text, on, off, active, key) => {
      const button = h(
        'button',
        {
          type: 'button',
          'aria-pressed': 'false',
          onclick: () => (active() ? off() : on()),
        },
        text,
      )

      store.on(key, () => button.setAttribute('aria-pressed', String(active())))

      return button
    }

    let kept = null

    group = h(
      'div.pb-group',
      { role: 'group', 'aria-label': 'State' },
      h('span', 'State'),
      toggle(
        'no permission',
        () => store.set('accessibility', 'denied'),
        () => store.set('accessibility', 'granted'),
        () => store.get('accessibility') === 'denied',
        'accessibility',
      ),
      toggle(
        'no rules',
        () => {
          kept = store.get('projectRules')
          store.set('projectRules', [])
        },
        () => store.set('projectRules', kept || UI2.data.projectRules),
        () => !store.get('projectRules').length,
        'projectRules',
      ),
    )
  }

  document.querySelector('.pb-end')?.before(group)

  return () => {
    shown -= 1
    if (!shown) group.remove()
  }
}

/* ---------- small parts ---------- */

// A quiet "Saved" next to the thing that changed. Call .ping() after a save.
S.saved = () => {
  const node = h('span.st-saved', { role: 'status' })
  let timer = 0

  node.ping = () => {
    clearTimeout(timer)
    delete node.dataset.off
    node.replaceChildren(h('span.st-saved-in', icon('check', { size: 12 }), 'Saved'))

    timer = setTimeout(() => {
      node.dataset.off = ''
      timer = setTimeout(() => node.replaceChildren(), 200)
    }, 1600)
  }

  return node
}

// Roving radio group. Arrow keys move and pick.
S.radios = (container, label, buttons, { value, onPick }) => {
  let current = value

  container.setAttribute('role', 'radiogroup')
  container.setAttribute('aria-label', label)

  const set = (next) => {
    current = next

    for (const button of buttons) {
      const on = button.dataset.value === current

      button.setAttribute('aria-checked', String(on))
      button.tabIndex = on ? 0 : -1
    }

    container.move?.()
  }

  for (const button of buttons) {
    button.type = 'button'
    button.setAttribute('role', 'radio')

    button.addEventListener('click', () => {
      const changed = button.dataset.value !== current

      set(button.dataset.value)
      onPick(current, changed)
    })
  }

  container.addEventListener('keydown', (event) => {
    const index = buttons.indexOf(event.target)
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]

    if (index < 0 || (!step && event.key !== 'Home' && event.key !== 'End')) return

    event.preventDefault()
    event.stopPropagation()

    const next = step
      ? buttons[(index + step + buttons.length) % buttons.length]
      : event.key === 'Home'
        ? buttons[0]
        : buttons.at(-1)

    next.focus()
    next.click()
  })

  set(value)
  container.set = set

  return container
}

S.check = () => h('span.st-check', { 'aria-hidden': 'true' }, icon('check', { strokeWidth: 3 }))

/* ---------- themes ---------- */

S.themes = [
  { id: 'gradient', name: 'Gradient', line: 'Soft light in the corner' },
  { id: 'graphite', name: 'Graphite', line: 'Flat dark gray' },
  { id: 'noise', name: 'Noise', line: 'Black with a fine grain' },
]

// The real window in small. kind: row (A), window (B), corner (C).
S.mini = (theme, kind) => {
  const row = (...parts) =>
    h('span.st-mini-entry', ...parts.map((width) => h('i', { style: { width } })))

  return h(
    'span.st-mini',
    { 'data-theme': theme, 'data-kind': kind, 'aria-hidden': 'true' },
    h('span.st-mini-lights', h('i'), h('i'), h('i')),
    h('span.st-mini-side', h('i'), h('i'), h('i'), h('i')),
    h(
      'span.st-mini-card',
      h('b'),
      h('span.st-mini-list', row('88%', '54%'), row('72%', '80%'), row('64%', '40%')),
    ),
    kind === 'window' &&
      h(
        'span.st-mini-pill',
        ...[5, 9, 13, 8, 11, 6].map((height) => h('i', { style: { height: `${height}px` } })),
      ),
  )
}

S.themeTiles = (kind, className, { saved, onPick } = {}) => {
  const tiles = S.themes.map(({ id, name, line }) =>
    h(
      'button',
      { class: `st-tile ${className}`, 'data-value': id, 'aria-label': name },
      h('span.st-tile-art', S.mini(id, kind), S.check()),
      h('span.st-tile-name', name, kind === 'window' && h('span.st-tile-line', line)),
    ),
  )

  const list = h('div.st-tiles', { 'data-kind': kind }, ...tiles)

  S.radios(list, 'Theme', tiles, {
    value: store.get('theme'),
    onPick: (value, changed) => {
      if (!changed) return

      // The shell scrolls to the section of the URL after a theme change, so put the page back.
      const scroll = list.closest('.sh-scroll')
      const top = scroll.scrollTop

      store.set('theme', value)
      scroll.scrollTo({ top, behavior: 'instant' })
      saved?.ping()
      onPick?.(value)
    },
  })

  // One ring travels between the tiles.
  list.move = UI2.glide(list, () => list.querySelector('[aria-checked="true"] .st-tile-art'), {
    class: 'st-ring',
  })

  const stop = store.on('theme', (value) => list.set(value))

  return { el: list, stop }
}

/* ---------- shortcuts ---------- */

const modifierNames = ['control', 'option', 'shift', 'command']
const symbols = { control: '⌃', option: '⌥', shift: '⇧', command: '⌘' }

const modifierKeys = [
  ['ControlLeft', 59, 'control', 'left'],
  ['ControlRight', 62, 'control', 'right'],
  ['AltLeft', 58, 'option', 'left'],
  ['AltRight', 61, 'option', 'right'],
  ['ShiftLeft', 56, 'shift', 'left'],
  ['ShiftRight', 60, 'shift', 'right'],
  ['MetaLeft', 55, 'command', 'left'],
  ['MetaRight', 54, 'command', 'right'],
]

const letters = {
  A: 0,
  S: 1,
  D: 2,
  F: 3,
  H: 4,
  G: 5,
  Z: 6,
  X: 7,
  C: 8,
  V: 9,
  B: 11,
  Q: 12,
  W: 13,
  E: 14,
  R: 15,
  Y: 16,
  T: 17,
  O: 31,
  U: 32,
  I: 34,
  P: 35,
  L: 37,
  J: 38,
  K: 40,
  N: 45,
  M: 46,
}

const digits = { 1: 18, 2: 19, 3: 20, 4: 21, 5: 23, 6: 22, 7: 26, 8: 28, 9: 25, 0: 29 }

const functionKeys = [
  122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90,
]

const numpad = [82, 83, 84, 85, 86, 87, 88, 89, 91, 92]

const named = [
  ['Equal', 24, '='],
  ['Minus', 27, '-'],
  ['BracketRight', 30, ']'],
  ['BracketLeft', 33, '['],
  ['Quote', 39, "'"],
  ['Semicolon', 41, ';'],
  ['Backslash', 42, '\\'],
  ['Comma', 43, ','],
  ['Slash', 44, '/'],
  ['Period', 47, '.'],
  ['Backquote', 50, '`'],
  ['IntlBackslash', 10, '§'],
  ['Enter', 36, 'Return'],
  ['Tab', 48, 'Tab'],
  ['Space', 49, 'Space'],
  ['Backspace', 51, 'Delete'],
  ['Escape', 53, 'Escape'],
  ['Delete', 117, 'Forward Delete'],
  ['Home', 115, 'Home'],
  ['End', 119, 'End'],
  ['PageUp', 116, 'Page Up'],
  ['PageDown', 121, 'Page Down'],
  ['ArrowLeft', 123, 'Left Arrow', '←'],
  ['ArrowRight', 124, 'Right Arrow', '→'],
  ['ArrowDown', 125, 'Down Arrow', '↓'],
  ['ArrowUp', 126, 'Up Arrow', '↑'],
  ['NumpadDecimal', 65, 'Numpad .'],
  ['NumpadMultiply', 67, 'Numpad *'],
  ['NumpadAdd', 69, 'Numpad +'],
  ['NumpadDivide', 75, 'Numpad /'],
  ['NumpadEnter', 76, 'Numpad Enter'],
  ['NumpadSubtract', 78, 'Numpad -'],
  ['NumpadEqual', 81, 'Numpad ='],
]

const keyTable = [
  ...Object.entries(letters).map(([label, keyCode]) => ({ code: `Key${label}`, keyCode, label })),
  ...Object.entries(digits).map(([label, keyCode]) => ({ code: `Digit${label}`, keyCode, label })),
  ...functionKeys.map((keyCode, index) => ({
    code: `F${index + 1}`,
    keyCode,
    label: `F${index + 1}`,
  })),
  ...numpad.map((keyCode, index) => ({
    code: `Numpad${index}`,
    keyCode,
    label: `Numpad ${index}`,
  })),
  ...modifierKeys.map(([code, keyCode, modifier, side]) => ({ code, keyCode, modifier, side })),
  ...named.map(([code, keyCode, label, cap]) => ({ code, keyCode, label, cap })),
]

const byCode = new Map(keyTable.map((key) => [key.code, key]))
const byKeyCode = new Map(keyTable.map((key) => [key.keyCode, key]))
const title = (text) => text[0].toUpperCase() + text.slice(1)

const noModifier =
  'Hold Control, Option, Shift or Command with the key, or press one modifier alone.'

const unknownKey = 'That key cannot be used in a shortcut.'
const clashText = 'Toggle and Hold cannot use the same shortcut.'

S.actions = [
  { id: 'toggle', name: 'Toggle', line: 'Press once to start recording and again to stop.' },
  {
    id: 'hold',
    name: 'Hold',
    line: 'Record while you hold it. A tap shorter than 200 ms is ignored.',
  },
]

S.actionName = (id) => S.actions.find((action) => action.id === id).name

// Caps of a shortcut: the codes that press each cap, and what is printed on it.
S.caps = (shortcut) => {
  if (!shortcut) return []

  const key = byKeyCode.get(shortcut.keyCode)

  if (shortcut.kind === 'modifier') return [sideCap(key)]

  return [
    ...shortcut.modifiers.map((modifier) => ({
      id: modifier,
      symbol: symbols[modifier],
      label: title(modifier),
      codes: modifierKeys.filter((item) => item[2] === modifier).map((item) => item[0]),
    })),
    { id: key.code, label: key.cap || key.label, codes: [key.code] },
  ]
}

const sideCap = (key) => ({
  id: key.code,
  symbol: symbols[key.modifier],
  label: title(key.modifier),
  side: title(key.side),
  codes: [key.code],
})

S.format = (shortcut) =>
  S.caps(shortcut)
    .map((cap) => [cap.side, cap.label].filter(Boolean).join(' '))
    .join(' + ')

const heldModifiers = (event) =>
  modifierNames.filter(
    (name) =>
      ({
        control: event.ctrlKey,
        option: event.altKey,
        shift: event.shiftKey,
        command: event.metaKey,
      })[name],
  )

// Same rule as shortcutFromKeyboard.
function read(event, lone) {
  const key = byCode.get(event.code)

  if (event.type === 'keyup') {
    if (key?.modifier && lone === event.code)
      return { lone: null, shortcut: { kind: 'modifier', keyCode: key.keyCode } }

    return { lone }
  }
  if (!key) return { lone: null, error: unknownKey }

  const modifiers = heldModifiers(event)

  if (key.modifier)
    return { lone: modifiers.length === 1 && modifiers[0] === key.modifier ? event.code : null }
  if (!modifiers.length) return { lone: null, error: noModifier }

  return { lone: null, shortcut: { kind: 'chord', keyCode: key.keyCode, modifiers } }
}

const same = (a, b) =>
  Boolean(a && b) &&
  a.kind === b.kind &&
  a.keyCode === b.keyCode &&
  (a.kind === 'modifier' || a.modifiers.join() === b.modifiers.join())

const defaults = structuredClone(UI2.data.hotkeys || {})

S.isDefault = () => {
  const now = store.get('hotkeys')

  return same(now.toggle, defaults.toggle) && same(now.hold, defaults.hold)
}

S.resetHotkeys = () => store.set('hotkeys', structuredClone(defaults))

/* Keys that are down right now. Every cap on the page follows them, so the page is also a tester. */
const down = new Set()
const pressListeners = new Set()
const tellPresses = () => pressListeners.forEach((listener) => listener(down))

function onPress(event) {
  if (!recording && event.target.closest?.('input, textarea')) return
  if (event.type === 'keydown') down.add(event.code)
  else {
    down.delete(event.code)
    // macOS sends no keyup for a key that is released while Command is down.
    if (event.code.startsWith('Meta')) down.clear()
  }

  tellPresses()
}

function clearPresses() {
  down.clear()
  tellPresses()
}

S.onPresses = (listener) => {
  if (!pressListeners.size) {
    window.addEventListener('keydown', onPress, true)
    window.addEventListener('keyup', onPress, true)
    window.addEventListener('blur', clearPresses)
  }

  pressListeners.add(listener)

  return () => {
    pressListeners.delete(listener)
    if (pressListeners.size) return

    window.removeEventListener('keydown', onPress, true)
    window.removeEventListener('keyup', onPress, true)
    window.removeEventListener('blur', clearPresses)
    down.clear()
  }
}

// Caps of what is held while recording. One modifier alone shows its side.
function heldCaps() {
  const keys = [...down].map((code) => byCode.get(code)).filter(Boolean)
  const modifiers = keys.filter((key) => key.modifier)

  if (keys.length === 1 && modifiers.length === 1) return [{ ...sideCap(modifiers[0]) }]

  const names = modifierNames.filter((name) => modifiers.some((key) => key.modifier === name))

  return [
    ...names.map((name) => ({ id: name, symbol: symbols[name], label: title(name), codes: [] })),
    ...keys
      .filter((key) => !key.modifier)
      .slice(0, 1)
      .map((key) => ({ id: key.code, label: key.cap || key.label, codes: [] })),
  ]
}

S.cap = (cap, size) =>
  h(
    'span.st-cap',
    { 'data-size': size, 'data-mod': cap.symbol ? '' : undefined, 'data-key': cap.id },
    cap.symbol && h('b', cap.symbol),
    size === 'lg' && cap.side && h('em', cap.side),
    h('i', size === 'lg' ? cap.label : [cap.side, cap.label].filter(Boolean).join(' ')),
  )

// A row of caps that press down with the real keys.
S.capRow = (size) => {
  const node = h('span.st-caps', { 'data-size': size })
  let caps = []

  const press = () => {
    for (const [index, cap] of caps.entries()) {
      const on = cap.held || cap.codes.some((code) => down.has(code))

      if (on) node.children[index].dataset.down = ''
      else delete node.children[index].dataset.down
    }
  }

  node.show = (next) => {
    const before = new Map([...node.children].map((child) => [child.dataset.key, child]))

    caps = next

    node.replaceChildren(
      ...next.map((cap) => {
        const old = before.get(cap.id)

        if (old) return old

        const made = S.cap(cap, size)

        void UI2.animate(
          made,
          [
            { opacity: 0, scale: 0.8 },
            { opacity: 1, scale: 1 },
          ],
          { duration: 260, easing: UI2.ease.soft },
        )

        return made
      }),
    )

    press()
  }

  node.stop = S.onPresses(press)

  return node
}

let recording = null

S.isRecording = () => recording !== null

// One shortcut: what it is, and recording a new one. paint(state) draws it.
// state: { shortcut, listening, held, error, clash }. clash is a recorded shortcut that the other action already uses.
S.hotkey = (action, paint, onSaved) => {
  const other = action === 'toggle' ? 'hold' : 'toggle'
  const state = { action, other, listening: false, held: [], error: '', clash: null }
  let lone = null
  let stopPresses = null

  const emit = () => {
    state.shortcut = store.get('hotkeys')[action]
    paint(state)
  }

  const write = (patch) => {
    store.set('hotkeys', (now) => ({ ...now, ...patch }))
    onSaved?.()
  }

  function listen(event) {
    event.preventDefault()
    event.stopPropagation()

    if (event.type === 'keydown' && event.repeat) return
    if (event.type === 'keydown' && event.code === 'Escape' && !heldModifiers(event).length)
      return self.stop('escape')

    const step = read(event, lone)

    lone = step.lone
    if (event.type === 'keydown') state.error = step.error || ''
    if (step.shortcut) return finish(step.shortcut)

    emit()
  }

  function finish(shortcut) {
    const current = store.get('hotkeys')

    self.stop('done')
    if (same(current[other], shortcut)) {
      state.clash = shortcut
      state.error = clashText
      emit()
    } else if (!same(current[action], shortcut)) write({ [action]: shortcut })

    self.onDone?.(!state.clash)
  }

  const cancel = () => self.stop('blur')

  const self = {
    state,
    start() {
      recording?.stop('other')
      recording = self
      lone = null
      Object.assign(state, { listening: true, error: '', clash: null, held: [] })
      window.addEventListener('keydown', listen, true)
      window.addEventListener('keyup', listen, true)
      window.addEventListener('blur', cancel)
      window.addEventListener('hashchange', cancel)

      stopPresses = S.onPresses(() => {
        state.held = heldCaps()
        emit()
      })

      emit()
    },
    stop(reason) {
      if (!state.listening) return

      recording = null
      stopPresses()
      window.removeEventListener('keydown', listen, true)
      window.removeEventListener('keyup', listen, true)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('hashchange', cancel)
      Object.assign(state, { listening: false, held: [], error: '' })
      emit()
      self.onStop?.(reason)
    },
    clear() {
      Object.assign(state, { error: '', clash: null })
      write({ [action]: null })
    },
    // Takes the shortcut from the other action.
    take() {
      const shortcut = state.clash

      Object.assign(state, { error: '', clash: null })
      write({ [action]: shortcut, [other]: null })
      self.onDone?.(true)
    },
    dismiss() {
      Object.assign(state, { error: '', clash: null })
      emit()
    },
    destroy() {
      self.stop('unmount')
      stopStore()
    },
  }

  const stopStore = store.on('hotkeys', () => {
    Object.assign(state, { error: '', clash: null })
    emit()
  })

  queueMicrotask(emit)

  return self
}

// The message under a shortcut: an error, or a clash with a way out.
S.hotkeyMessage = (extra) => {
  const node = h('div.st-msg', { role: 'alert', hidden: true })

  node.show = (control) => {
    const { error, clash, other, action, listening } = control.state
    const text = error

    if (text)
      node.replaceChildren(
        ...[
          icon('circle-alert', { size: 14 }),
          h('span', text),
          clash &&
            UI2.button({
              label: `Use ${S.format(clash)} for ${S.actionName(action)}`,
              variant: 'outline',
              size: 'xs',
              tooltip: `${S.actionName(other)} becomes unset`,
              onClick: () => control.take(),
            }),
          clash && extra,
        ].filter(Boolean),
      )
    if (!text && listening && node.hidden) return

    void UI2.collapse(node, Boolean(text), { duration: 220 })
  }

  return node
}

S.permission = () => {
  const button = UI2.button({
    label: 'Allow Accessibility',
    variant: 'secondary',
    size: 'sm',
    onClick: () => {
      button.disabled = true
      button.replaceChildren(icon('loader-circle', { class: 'spin' }), 'Waiting for macOS')

      setTimeout(() => {
        store.set('accessibility', 'granted')
        UI2.toast('Accessibility allowed', { type: 'success' })
      }, 1600)
    },
  })

  const inner = h(
    'div.alert.st-alert',
    { role: 'status' },
    icon('shield'),
    h('span', 'Hotkeys and pasting need Accessibility permission.'),
    button,
  )

  const node = h('div.st-permission', inner)

  const paint = () => {
    const denied = store.get('accessibility') === 'denied'

    if (denied) {
      button.disabled = false
      button.replaceChildren('Allow Accessibility')
    }

    void UI2.collapse(node, denied)
  }

  node.hidden = store.get('accessibility') !== 'denied'
  node.stop = store.on('accessibility', paint)

  return node
}

/* ---------- sounds ---------- */

S.sounds = (UI2.data.sounds || []).filter((sound) => sound.id !== 'off')

S.soundName = (id) => (UI2.data.sounds.find((sound) => sound.id === id) || {}).name

let audio = null
let live = null

const decode = new Map()

async function buffer(id, cue) {
  const key = `${id}/${cue}`

  if (!decode.has(key)) {
    const bytes = Uint8Array.from(atob(UI2.data.cues[id][cue].mp3), (char) => char.charCodeAt(0))

    decode.set(key, audio.decodeAudioData(bytes.buffer))
  }

  return decode.get(key)
}

S.gap = 260

// Plays the cues one after another. A new call cuts the last one. onCue(cue, ms) runs when a cue starts.
S.play = async (id, cues, { onCue, onEnd } = {}) => {
  live?.stop()

  const run = { done: false, sources: [], timers: [] }

  run.stop = () => {
    if (run.done) return

    run.done = true
    run.timers.forEach(clearTimeout)

    for (const source of run.sources)
      try {
        source.stop()
      } catch {
        /* it never started */
      }

    if (live === run) live = null

    onEnd?.()
  }

  live = run

  let at = 0

  for (const cue of cues) {
    const { ms } = UI2.data.cues[id][cue]

    run.timers.push(
      setTimeout(async () => {
        onCue?.(cue, ms)

        try {
          audio ??= new AudioContext()

          const [decoded] = await Promise.all([buffer(id, cue), audio.resume()])

          if (run.done) return

          const source = audio.createBufferSource()

          source.buffer = decoded
          source.connect(audio.destination)
          run.sources.push(source)
          source.start()
        } catch {
          /* no audio device */
        }
      }, at),
    )

    at += ms + S.gap
  }

  run.timers.push(setTimeout(() => run.stop(), at))
}

S.stopSound = () => live?.stop()

// The real shape of a cue. One bar is 20 ms, so a short sound looks short.
S.wave = (id, cue) => {
  const sound = UI2.data.cues[id]
  const peaks = sound ? sound[cue].peaks : Array(20).fill(0)

  const bars = peaks.map((peak) =>
    h('i', { style: { '--peak': peak }, 'data-quiet': peak === 0 ? '' : undefined }),
  )

  const node = h('span.st-wave', { 'aria-hidden': 'true' }, ...bars)

  node.play = () => {
    for (const [index, bar] of bars.entries())
      void UI2.animate(
        bar,
        [
          { transform: 'scaleY(0.2)', opacity: 0.4 },
          { transform: 'scaleY(1.35)', opacity: 1, offset: 0.25 },
          { transform: 'scaleY(1)', opacity: 1, offset: 0.6 },
          { transform: 'scaleY(1)', opacity: 1 },
        ],
        { duration: 520, delay: index * 20, fill: 'backwards', easing: 'ease-out' },
      )
  }

  return node
}

S.playIcon = () => h('span.st-playicon', { 'aria-hidden': 'true' }, icon('play'), icon('square'))

/* ---------- project rules ---------- */

const apps = {
  'com.todesktop.230313mzl4w4u92': 'mouse-pointer-2',
  'com.tinyspeck.slackmacgap': 'hash',
  'com.google.Chrome': 'globe',
  'com.mitchellh.ghostty': 'square-terminal',
  'com.linear': 'layers',
  'notion.id': 'notebook-pen',
  'com.apple.mail': 'mail',
  'com.apple.Notes': 'sticky-note',
  'com.apple.MobileSMS': 'message-square',
}

const titles = {
  'com.todesktop.230313mzl4w4u92': 'kit.css — openyap — Cursor',
  'com.google.Chrome': 'Fix the pill - openyap · Pull request - Google Chrome',
  'com.mitchellh.ghostty': 'openyap — zsh',
}

S.sampleTitle = (bundleId) => titles[bundleId] || ''

S.app = (bundleId) => {
  const known = (UI2.data.apps || []).find((app) => app.bundleId === bundleId)

  return {
    bundleId,
    name: known ? known.appName : bundleId,
    icon: apps[bundleId] || 'app-window',
    known: Boolean(known),
  }
}

S.appIcon = (bundleId) => h('span.st-app', { 'aria-hidden': 'true' }, icon(S.app(bundleId).icon))

S.patternError = (pattern) =>
  pattern.split('{project}').length === 2 ? '' : 'Include {project} exactly once'

// Short version of matchProject: * takes as much as it can, {project} as little as it can.
S.match = (pattern, text) => {
  const escape = (part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  const source = pattern
    .split(/(\{project\}|\*)/)
    .map((part) =>
      part === '*' ? '([^]*)' : part === '{project}' ? '(?<project>[^]+?)' : escape(part),
    )
    .join('')

  return new RegExp(`^${source}$`).exec(text)?.groups.project.trim() || null
}

// 'a * {project}' as text, * and {project} pieces.
S.tokens = (pattern) =>
  pattern
    .split(/(\{project\}|\*)/)
    .filter(Boolean)
    .map((part) => ({
      part,
      kind: part === '*' ? 'any' : part === '{project}' ? 'project' : 'text',
    }))

S.patternView = (pattern) =>
  h(
    'span.st-pattern',
    { title: pattern },
    ...S.tokens(pattern).map(({ part, kind }) =>
      kind === 'text'
        ? h('span', part)
        : h(`span.st-token`, { 'data-kind': kind }, kind === 'any' ? 'any text' : 'project'),
    ),
  )

const ids = new WeakMap()
let count = 0

S.rules = {
  newId: () => `rule-${(count += 1)}`,
  id(rule) {
    if (!ids.has(rule)) ids.set(rule, S.rules.newId())

    return ids.get(rule)
  },
  // Rules of one app sit together, in their own order, because the first match of an app wins.
  list() {
    const all = store.get('projectRules')
    const order = [...new Set(all.map((rule) => rule.bundleId))]

    return order.flatMap((bundleId) => all.filter((rule) => rule.bundleId === bundleId))
  },
  groups() {
    return [...Map.groupBy(store.get('projectRules'), (rule) => rule.bundleId)].map(
      ([bundleId, list]) => ({ bundleId, list }),
    )
  },
  get: (id) => store.get('projectRules').find((rule) => S.rules.id(rule) === id),
  add(rule, id = S.rules.newId()) {
    ids.set(rule, id)
    store.set('projectRules', (all) => [...all, rule])

    return id
  },
  update(id, patch) {
    store.set('projectRules', (all) =>
      all.map((rule) => {
        if (S.rules.id(rule) !== id) return rule

        const next = { ...rule, ...patch }

        ids.set(next, id)

        return next
      }),
    )
  },
  remove(id) {
    const before = store.get('projectRules')
    const rule = S.rules.get(id)

    store.set(
      'projectRules',
      before.filter((item) => item !== rule),
    )

    UI2.toast(`Rule for ${S.app(rule.bundleId).name} deleted`, {
      icon: 'trash-2',
      action: {
        label: 'Undo',
        onClick: () =>
          store.set('projectRules', (all) => {
            const next = [...all]

            next.splice(Math.min(before.indexOf(rule), next.length), 0, rule)

            return next
          }),
      },
    })
  },
  // Moves a rule between the rules of its app.
  move(bundleId, from, to) {
    const all = store.get('projectRules')
    const own = all.filter((rule) => rule.bundleId === bundleId)

    if (to < 0 || to >= own.length || from === to) return false

    own.splice(to, 0, ...own.splice(from, 1))

    let index = 0

    store.set(
      'projectRules',
      all.map((rule) => (rule.bundleId === bundleId ? own[index++] : rule)),
    )

    return true
  },
}

// A field that shows {project} and * as tokens while you type.
S.patternInput = ({ value, label, onInput, onBlur, autofocus }) => {
  const view = h('div.st-pat-view', { 'aria-hidden': 'true' })

  const field = h('input', {
    type: 'text',
    value,
    'aria-label': label,
    placeholder: '* — {project} — App name',
    autocomplete: 'off',
    spellcheck: 'false',
    'data-autofocus': autofocus ? '' : undefined,
    oninput: () => {
      paint()
      onInput(field.value)
    },
    onscroll: () => (view.scrollLeft = field.scrollLeft),
    onblur: () => onBlur?.(),
  })

  const insert = (text, name) =>
    h(
      'button.st-insert.press',
      {
        type: 'button',
        'aria-label': `Insert ${name}`,
        onmousedown: (event) => event.preventDefault(),
        onclick: () => {
          const focused = document.activeElement === field
          const start = focused ? field.selectionStart : field.value.length
          const end = focused ? field.selectionEnd : start

          field.setRangeText(text, start, end, 'end')
          field.focus()
          paint()
          onInput(field.value)
        },
      },
      text,
    )

  const project = insert('{project}', 'project')

  const node = h(
    'div.input-group.st-pat',
    h('div.st-pat-field', view, field),
    h('span.st-inserts', project, insert('*', 'any text')),
  )

  const paint = () => {
    view.replaceChildren(
      ...S.tokens(field.value).map(({ part, kind }) =>
        kind === 'text' ? part : h('span.st-mark', { 'data-kind': kind }, part),
      ),
    )

    view.scrollLeft = field.scrollLeft
    project.disabled = field.value.includes('{project}')
  }

  node.input = field

  node.set = (next) => {
    if (field.value === next) return

    field.value = next
    paint()
  }

  node.invalid = (bad) => {
    if (bad) node.setAttribute('aria-invalid', 'true')
    else node.removeAttribute('aria-invalid')

    field.setAttribute('aria-invalid', String(bad))
  }

  paint()

  return node
}

// Apps you dictated into, or any bundle ID you type.
S.pickApp = (anchor, current, onPick, { label = 'App', align = 'start' } = {}) => {
  const known = (UI2.data.apps || []).map((app) => ({
    value: app.bundleId,
    label: app.appName,
    description: app.bundleId,
    icon: S.app(app.bundleId).icon,
    selected: app.bundleId === current,
  }))

  let handle = null

  const list = UI2.command({
    items: known,
    placeholder: 'App or bundle ID',
    maxHeight: 264,
    empty: 'Type a bundle ID, such as com.example.app',
    onSelect: (item) => {
      handle.close('select')
      onPick(item.value)
    },
  })

  list.input.addEventListener('input', () => {
    const text = list.input.value.trim()
    const typed = /^[\w-]+(\.[\w-]+)+$/.test(text) && !known.some((item) => item.value === text)

    list.setItems(
      typed
        ? [...known, { value: text, label: `Use ${text}`, description: 'Bundle ID', icon: 'plus' }]
        : known,
    )
  })

  handle = UI2.popover(anchor, list.el, { align, pad: false, width: 300, label })
}

S.appButton = ({ bundleId, onPick, label = 'App' }) => {
  const node = h('button.select.st-appbutton', {
    type: 'button',
    'aria-haspopup': 'listbox',
    'aria-expanded': 'false',
  })

  node.set = (next) => {
    node.bundleId = next

    node.replaceChildren(
      next ? S.appIcon(next) : icon('app-window', { class: 'muted' }),
      h('span.truncate', { class: next ? '' : 'muted' }, next ? S.app(next).name : 'Choose an app'),
      icon('chevrons-up-down', { class: 'select-chevron' }),
    )

    node.setAttribute('aria-label', `${label}: ${next ? S.app(next).name : 'none'}`)
  }

  node.addEventListener('click', () =>
    S.pickApp(node, node.bundleId, (value) => {
      node.set(value)
      onPick(value)
    }),
  )

  node.set(bundleId)

  return node
}

// Edits a rule and saves each valid change. A rule that breaks a constraint stays as it was, with the reason under the field.
// onChange({ bundleId, pattern, valid }) runs on each edit.
S.ruleEditor = ({ id, rule, saved, onChange, autofocus }) => {
  const draft = { ...(rule || { bundleId: '', pattern: '' }) }
  let touched = Boolean(rule)
  let stored = Boolean(rule)

  const error = h('p.field-error', { role: 'alert', hidden: true })
  const appError = h('p.field-error', { role: 'alert', hidden: true })
  const result = h('span.st-result', { role: 'status' })

  const commit = () => {
    const problem = S.patternError(draft.pattern)

    error.textContent = problem ? `${stored ? 'Not saved. ' : ''}${problem}` : ''
    void UI2.collapse(error, Boolean(problem) && touched, { duration: 180 })
    pattern.invalid(Boolean(problem) && touched)

    const noApp = !draft.bundleId && !problem

    appError.textContent = 'Enter a bundle ID'
    void UI2.collapse(appError, noApp && touched, { duration: 180 })
    trial()

    const valid = !problem && Boolean(draft.bundleId)

    if (valid) {
      const next = { bundleId: draft.bundleId, pattern: draft.pattern }

      if (!stored) {
        stored = true
        S.rules.add(next, id)
        saved?.ping()
      } else {
        const now = S.rules.get(id)

        if (now && (now.bundleId !== next.bundleId || now.pattern !== next.pattern)) {
          S.rules.update(id, next)
          saved?.ping()
        }
      }
    }

    onChange?.({ ...draft, valid })
  }

  const app = S.appButton({
    bundleId: draft.bundleId,
    onPick: (value) => {
      draft.bundleId = value
      if (!draft.pattern) pattern.input.focus()

      test.placeholder = S.sampleTitle(value) || 'Paste a window title'
      commit()
    },
  })

  const pattern = S.patternInput({
    value: draft.pattern,
    label: 'Window title pattern',
    autofocus,
    onInput: (value) => {
      draft.pattern = value
      if (value.includes('{project}')) touched = true

      commit()
    },
    onBlur: () => {
      if (!draft.pattern && !stored) return

      touched = true
      commit()
    },
  })

  const test = UI2.input({
    placeholder: S.sampleTitle(draft.bundleId) || 'Paste a window title',
    label: 'Try a window title',
    onInput: () => trial(),
    attrs: {
      onkeydown: (event) => {
        if (event.key !== 'Tab' || event.shiftKey || test.value || !S.sampleTitle(draft.bundleId))
          return

        event.preventDefault()
        test.value = S.sampleTitle(draft.bundleId)
        trial()
      },
    },
  })

  function trial() {
    const text = test.value.trim()
    const ok = !S.patternError(draft.pattern)
    const match = text && ok ? S.match(draft.pattern, text) : null

    result.dataset.state = !text || !ok ? 'idle' : match ? 'match' : 'miss'

    result.replaceChildren(
      ...(!text
        ? []
        : !ok
          ? ['Fix the pattern first']
          : match
            ? [icon('check', { size: 12 }), 'Project', h('b', match)]
            : ['No match']),
    )
  }

  const node = h(
    'div.st-editor',
    h('div.field.st-editor-app', h('span.label', 'App'), app, appError),
    h('div.field.st-editor-pattern', h('span.label', 'Window title pattern'), pattern, error),
    h('div.field.st-editor-try', h('span.label', 'Try a title', result), test),
  )

  node.isStored = () => stored
  node.draft = draft

  return node
}

// Drag and arrow keys for a vertical list. handle is a button inside each item.
S.sortable = (list, { item, handle, onMove }) => {
  list.addEventListener('pointerdown', (event) => {
    const grip = event.target.closest(handle)

    if (!grip || event.button) return

    event.preventDefault()
    grip.focus({ preventScroll: true })

    const items = [...list.querySelectorAll(item)]
    const node = grip.closest(item)
    const from = items.indexOf(node)
    const boxes = items.map((each) => each.getBoundingClientRect())
    const step = boxes.length > 1 ? boxes[1].top - boxes[0].top : boxes[0].height
    const start = event.clientY
    let to = from

    grip.setPointerCapture(event.pointerId)
    list.dataset.sorting = ''
    node.dataset.dragging = ''

    const move = (next) => {
      const low = boxes[0].top - boxes[from].top
      const high = boxes.at(-1).bottom - boxes[from].bottom
      const y = Math.max(low - 8, Math.min(high + 8, next.clientY - start))

      to = Math.max(0, Math.min(items.length - 1, from + Math.round(y / step)))
      node.style.transform = `translateY(${y}px)`

      items.forEach((each, index) => {
        if (each === node) return

        const shift = index > from && index <= to ? -step : index < from && index >= to ? step : 0

        each.style.transform = shift ? `translateY(${shift}px)` : ''
      })
    }

    const end = () => {
      grip.removeEventListener('pointermove', move)
      delete node.dataset.dragging
      node.style.transform = `translateY(${(to - from) * step}px)`

      setTimeout(
        () => {
          delete list.dataset.sorting
          items.forEach((each) => (each.style.transform = ''))
          if (to !== from) onMove(node, from, to)
        },
        UI2.reduced() ? 0 : 200,
      )
    }

    grip.addEventListener('pointermove', move)
    grip.addEventListener('pointerup', end, { once: true })
    grip.addEventListener('pointercancel', end, { once: true })
  })

  list.addEventListener('keydown', (event) => {
    const grip = event.target.closest(handle)
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]

    if (!grip || !step) return

    event.preventDefault()

    const items = [...list.querySelectorAll(item)]
    const from = items.indexOf(grip.closest(item))
    const to = from + step

    if (to < 0 || to >= items.length) return

    UI2.flip(list, () => onMove(items[from], from, to), { selector: item })
    grip.focus()
  })
}

S.grip = (name) =>
  h(
    'button.st-grip',
    {
      type: 'button',
      'aria-label': `Move ${name}. Use the up and down arrow keys.`,
      title: 'Drag to reorder',
    },
    icon('grip-vertical', { size: 14 }),
  )

S.noRules = (onAdd, label = 'Add rule') =>
  UI2.empty({
    icon: 'folder-open',
    title: 'No project rules',
    description:
      'VS Code, Cursor and Terminal already report their project. Add a rule for another app.',
    actions: UI2.button({ label, icon: 'plus', variant: 'secondary', onClick: onAdd }),
  })

S.orderNote = 'The first rule of an app that matches the title wins.'

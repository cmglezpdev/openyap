const { h, icon, store } = UI2
const S = UI2.settings

const resetButton = (onReset) => {
  const button = UI2.button({
    label: 'Reset to defaults',
    icon: 'rotate-ccw',
    variant: 'ghost',
    size: 'sm',
    onClick: () => {
      S.resetHotkeys()
      onReset?.()
    },
  })

  const node = h('div.st-reset', button)
  const paint = () => UI2.collapse(node, !S.isDefault(), { duration: 220 })

  node.hidden = S.isDefault()
  node.stop = store.on('hotkeys', paint)

  return node
}

const listenHint =
  'Press the shortcut, or Escape to cancel. Release a modifier on its own to use it alone.'

// What the field shows: the shortcut, the keys you hold, or a prompt.
function showCaps(row, prompt, state) {
  const caps = state.listening
    ? state.held.map((cap) => ({ ...cap, held: true }))
    : S.caps(state.shortcut)

  row.show(caps)
  prompt.hidden = caps.length > 0
  prompt.textContent = state.listening ? 'Press keys' : 'Not set'
  prompt.classList.toggle('text-shimmer', state.listening)
}

/* A: a field in the row turns into the recorder. */
function rowsRecorder(action) {
  const saved = S.saved()
  const caps = S.capRow('sm')
  const prompt = h('span.st-prompt')
  const message = S.hotkeyMessage()
  const hint = h('p.st-hint', { role: 'status', hidden: true }, listenHint)

  const field = h(
    'button.st-rec.press',
    {
      type: 'button',
      onclick: () => (control.state.listening ? control.stop('cancel') : control.start()),
      onblur: () => control.stop('blur'),
    },
    prompt,
    caps,
  )

  const clear = UI2.button({
    icon: 'x',
    variant: 'ghost',
    size: 'icon-sm',
    ariaLabel: `Clear ${action.name}`,
    onClick: () => {
      if (control.state.listening) control.stop('cancel')
      else control.clear()
    },
    attrs: { onmousedown: (event) => event.preventDefault() },
  })

  const control = S.hotkey(
    action.id,
    (state) => {
      showCaps(caps, prompt, state)

      const name = state.shortcut ? S.format(state.shortcut) : 'not set'

      field.setAttribute(
        'aria-label',
        state.listening ? `Recording ${action.name}` : `${action.name}: ${name}. Change`,
      )

      field.dataset.testid = `${action.id}-shortcut`
      if (state.listening) field.dataset.listening = ''
      else delete field.dataset.listening

      field.toggleAttribute('data-capture-keys', state.listening)
      clear.style.visibility = state.listening || state.shortcut ? '' : 'hidden'

      clear.setAttribute(
        'aria-label',
        state.listening ? 'Cancel recording' : `Clear ${action.name}`,
      )

      void UI2.collapse(hint, state.listening && !state.error, { duration: 220 })
      message.show(control)
    },
    () => saved.ping(),
  )

  return {
    el: S.row({
      title: action.name,
      line: action.line,
      saved,
      control: [field, clear],
      below: h('div.st-row-below', hint, message),
    }),
    stop: [control.destroy, caps.stop],
    saved,
  }
}

/* B: big caps, and a keyboard that shows where they are. */
const boardRows = [
  ['Escape:esc:1.6', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'],
  [
    'Backquote:`',
    'Digit1:1',
    'Digit2:2',
    'Digit3:3',
    'Digit4:4',
    'Digit5:5',
    'Digit6:6',
    'Digit7:7',
    'Digit8:8',
    'Digit9:9',
    'Digit0:0',
    'Minus:-',
    'Equal:=',
    'Backspace:delete:1.6:end',
  ],
  [
    'Tab:tab:1.6:start',
    ...'QWERTYUIOP'.split('').map((key) => `Key${key}:${key}`),
    'BracketLeft:[',
    'BracketRight:]',
    'Backslash:\\',
  ],
  [
    'CapsLock:caps lock:1.9:start',
    ...'ASDFGHJKL'.split('').map((key) => `Key${key}:${key}`),
    'Semicolon:;',
    "Quote:'",
    'Enter:return:1.9:end',
  ],
  [
    'ShiftLeft:⇧:2.45:start',
    ...'ZXCVBNM'.split('').map((key) => `Key${key}:${key}`),
    'Comma:,',
    'Period:.',
    'Slash:/',
    'ShiftRight:⇧:2.45:end',
  ],
  [
    'Fn:fn',
    'ControlLeft:⌃',
    'AltLeft:⌥',
    'MetaLeft:⌘:1.3',
    'Space::5.5',
    'MetaRight:⌘:1.3',
    'AltRight:⌥',
    'ArrowLeft:←',
    'ArrowUp:↑',
    'ArrowDown:↓',
    'ArrowRight:→',
  ],
]

function board() {
  const keys = new Map()

  const key = (spec) => {
    const [code, label = code, size = 1, align] = spec.split(':')

    const node = h(
      'span.st-key',
      {
        style: { flexGrow: size },
        'data-align': align,
        'data-long': label.length > 2 ? '' : undefined,
      },
      h('i', label),
    )

    keys.set(code, node)

    return node
  }

  const node = h(
    'div.st-board',
    { role: 'img', 'aria-label': 'Keyboard with the keys of your shortcuts marked' },
    ...boardRows.map((row, index) =>
      h('div.st-board-row', { 'data-first': index === 0 ? '' : undefined }, ...row.map(key)),
    ),
  )

  let focus = null

  const paint = () => {
    const now = store.get('hotkeys')

    for (const item of keys.values()) {
      delete item.dataset.on
      delete item.dataset.dim
    }

    // While a shortcut is recorded, only the keys you press show.
    if (focus === 'none') return

    for (const { id } of S.actions)
      for (const cap of S.caps(now[id]))
        for (const code of cap.codes) {
          const item = keys.get(code)

          if (!item) continue

          const mine = !focus || focus === id

          item.dataset.on = ''
          if (mine) delete item.dataset.dim
          else if (item.dataset.lit !== focus) item.dataset.dim = ''
          if (mine) item.dataset.lit = id
        }

    // Keys of the focused action win over the other one.
    if (focus)
      for (const cap of S.caps(now[focus]))
        for (const code of cap.codes) delete keys.get(code)?.dataset.dim
  }

  const stops = [
    store.on('hotkeys', paint),
    S.onPresses((down) => {
      for (const [code, item] of keys) item.toggleAttribute('data-down', down.has(code))
    }),
  ]

  paint()
  node.stop = stops

  node.focusOn = (id) => {
    focus = id
    paint()
  }

  return node
}

function tactileCard(action, keyboard) {
  const saved = S.saved()
  const caps = S.capRow('lg')
  const prompt = h('span.st-prompt')
  const message = S.hotkeyMessage()

  let wasListening = false

  const well = h(
    'button.st-well',
    {
      type: 'button',
      onclick: () => (control.state.listening ? control.stop('cancel') : control.start()),
      onblur: () => control.stop('blur'),
    },
    prompt,
    caps,
    h('span.st-well-hint', { 'aria-hidden': 'true' }, 'Click to change'),
  )

  const clear = UI2.button({
    label: 'Clear',
    variant: 'ghost',
    size: 'sm',
    onClick: () => (control.state.listening ? control.stop('cancel') : control.clear()),
    attrs: { onmousedown: (event) => event.preventDefault() },
  })

  const control = S.hotkey(
    action.id,
    (state) => {
      showCaps(caps, prompt, state)

      well.lastChild.textContent = state.listening
        ? 'Esc to cancel'
        : state.shortcut
          ? 'Click to change'
          : 'Click to set'

      well.setAttribute(
        'aria-label',
        state.listening
          ? `Recording ${action.name}`
          : `${action.name}: ${state.shortcut ? S.format(state.shortcut) : 'not set'}. Change`,
      )

      well.toggleAttribute('data-listening', state.listening)
      well.toggleAttribute('data-capture-keys', state.listening)
      clear.style.visibility = state.shortcut && !state.listening ? '' : 'hidden'
      message.show(control)
      if (state.listening !== wasListening) keyboard.focusOn(state.listening ? 'none' : null)

      wasListening = state.listening
    },
    () => saved.ping(),
  )

  const el = h(
    'div.card.st-hotcard',
    {
      'data-size': 'sm',
      'data-action': action.id,
      onpointerenter: () => !S.isRecording() && keyboard.focusOn(action.id),
      onpointerleave: () => !S.isRecording() && keyboard.focusOn(null),
    },
    h(
      'div.card-header',
      h('div.card-title', action.name, saved),
      h('div.card-description', action.line),
      h('div.card-action', clear),
    ),
    h('div.card-content', well, message),
  )

  return { el, stop: [control.destroy, caps.stop], saved }
}

/* C: the recorder is a popover, so the page never moves. */
function popRecorder(action) {
  const saved = S.saved()
  const caps = S.capRow('md')
  const prompt = h('span.st-prompt')

  const change = UI2.button({
    label: 'Change',
    variant: 'outline',
    size: 'sm',
    attrs: { 'aria-label': `Change ${action.name}` },
    onClick: () => open(),
  })

  const clear = UI2.button({
    label: 'Clear',
    variant: 'ghost',
    size: 'sm',
    attrs: { 'aria-label': `Clear ${action.name}` },
    onClick: () => control.clear(),
  })

  let handle = null
  let parts = null

  const control = S.hotkey(
    action.id,
    (state) => {
      if (!state.listening && !handle) showCaps(caps, prompt, { ...state, listening: false })

      clear.style.visibility = state.shortcut ? '' : 'hidden'
      change.firstChild.textContent = state.shortcut ? 'Change' : 'Set'
      if (!parts) return

      if (state.listening || state.clash)
        showCaps(
          parts.caps,
          parts.prompt,
          state.clash ? { ...state, shortcut: state.clash } : state,
        )

      parts.hint.hidden = !state.listening || Boolean(state.error)
      parts.message.show(control)
      handle?.update()
    },
    () => saved.ping(),
  )

  control.onDone = (ok) => {
    if (ok) setTimeout(() => handle?.close('done'), 260)
  }

  control.onStop = (reason) => {
    if (reason === 'escape' || reason === 'blur') handle?.close('escape')
  }

  function open() {
    const row = S.capRow('lg')

    const again = UI2.button({
      label: 'Record again',
      variant: 'ghost',
      size: 'xs',
      onClick: () => {
        control.start()
        stage.focus()
      },
    })

    parts = {
      caps: row,
      prompt: h('span.st-prompt'),
      hint: h('p.st-hint', { role: 'status' }, listenHint),
      message: S.hotkeyMessage(again),
    }

    const stage = h(
      'div.st-stage',
      {
        tabindex: '-1',
        'data-capture-keys': '',
        'data-autofocus': '',
        'aria-label': `Recording ${action.name}`,
      },
      parts.prompt,
      row,
    )

    handle = UI2.popover(
      change,
      h(
        'div.st-poprec',
        h('div.popover-title', `${action.name} shortcut`),
        stage,
        parts.hint,
        parts.message,
      ),
      {
        width: 320,
        align: 'end',
        label: `Record ${action.name}`,
        onClose: () => {
          const open = parts

          handle = null
          parts = null
          open.caps.stop()
          control.stop('close')
          control.dismiss()
        },
      },
    )

    if (handle) control.start()
  }

  return {
    el: S.field({
      title: action.name,
      line: action.line,
      saved,
      control: h(
        'div.st-slot',
        h('span.st-slot-caps', prompt, caps),
        h('span.st-slot-actions', clear, change),
      ),
    }),
    stop: [control.destroy, caps.stop, () => handle?.close('navigate')],
    saved,
  }
}

UI2.definePage('hotkeys', {
  variants: S.variants({
    A(el) {
      const permission = S.permission()
      const rows = S.actions.map(rowsRecorder)
      const reset = resetButton(() => rows.forEach((row) => row.saved.ping()))

      el.append(
        permission,
        h('div.items.st-list', ...rows.map((row) => row.el)),
        h('div.st-foot', reset),
      )

      return [permission.stop, reset.stop, rows.map((row) => row.stop)]
    },
    B(el) {
      const permission = S.permission()
      const keyboard = board()
      const cards = S.actions.map((action) => tactileCard(action, keyboard))
      const reset = resetButton(() => cards.forEach((card) => card.saved.ping()))

      el.append(
        permission,
        h('div.st-hotcards', ...cards.map((card) => card.el)),
        h('div.st-board-wrap', keyboard),
        h('div.st-foot', reset),
      )

      UI2.stagger(
        cards.map((card) => card.el),
        { step: 50 },
      )

      return [permission.stop, reset.stop, keyboard.stop, cards.map((card) => card.stop)]
    },
    C(el, ctx) {
      const permission = S.permission()
      const fields = S.actions.map(popRecorder)
      const reset = resetButton(() => fields.forEach((field) => field.saved.ping()))

      S.sectionLine(ctx, 'Start and stop a recording from any app.')

      el.append(
        permission,
        h('div.st-fields', ...fields.map((field) => field.el)),
        h('div.st-foot', reset),
      )

      return [permission.stop, reset.stop, fields.map((field) => field.stop)]
    },
  }),
})

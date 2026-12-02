// Prompt editor, test bench, dictation mock and speech takes.
const { h, icon, store } = UI2
const MD = UI2.md

/* ---------- waveform and mock recorder ---------- */

// wave(bars).start() animates until stop(). Only moves while it records.
MD.wave = (bars = 32) => {
  const el = h(
    'span.md-wave',
    { 'aria-hidden': 'true' },
    Array.from({ length: bars }, () => h('i')),
  )

  let frame = 0
  let from = 0

  const tick = (now) => {
    const t = (now - from) / 1000

    ;[...el.children].forEach((bar, index) => {
      const value = Math.abs(
        Math.sin(t * 5.2 + index * 0.55) *
          Math.sin(t * 2.3 + index * 0.21) *
          Math.cos(t * 7.1 + index),
      )

      bar.style.transform = `scaleY(${0.12 + value * 0.88})`
    })

    frame = requestAnimationFrame(tick)
  }

  return {
    el,
    start() {
      el.dataset.live = ''
      if (UI2.reduced()) return

      from = performance.now()
      frame = requestAnimationFrame(tick)
    },
    stop() {
      cancelAnimationFrame(frame)
      delete el.dataset.live
      for (const bar of el.children) bar.style.transform = ''
    },
  }
}

// Plays a pretend recording: onStart, onTick(seconds), onDone(seconds). Returns { start, stop, live }.
MD.recorder = (life, { onTick, onDone, limit = 2600 }) => {
  let timer = 0
  let clock = 0
  let began = 0
  const rec = { live: false }

  rec.start = () => {
    rec.live = true
    began = performance.now()
    clock = setInterval(() => onTick((performance.now() - began) / 1000), 100)
    timer = setTimeout(rec.stop, limit)
  }

  rec.stop = () => {
    if (!rec.live) return

    rec.live = false
    clearTimeout(timer)
    clearInterval(clock)
    onDone((performance.now() - began) / 1000)
  }

  life.add(() => {
    rec.live = false
    clearTimeout(timer)
    clearInterval(clock)
  })

  return rec
}

/* ---------- prompt editor ---------- */

// -> { field, status, count, reset, save, el }. The variants place the parts.
MD.promptEditor = (ctx, life, { className } = {}) => {
  const field = UI2.textarea({
    label: 'Cleanup prompt',
    value: MD.draft(),
    onInput: (text) => MD.setDraft(text),
    attrs: { maxlength: MD.maxPrompt, class: `textarea md-prompt ${className || ''}` },
  })

  const count = h('span.num.md-count-chars')
  const status = h('span.md-saved', { role: 'status' })
  const save = UI2.button({ label: 'Save', size: 'sm', onClick: () => MD.savePrompt() })

  const reset = UI2.button({
    label: 'Reset to default',
    icon: 'rotate-ccw',
    size: 'sm',
    variant: 'ghost',
    onClick: () => MD.resetPrompt(),
  })

  const discard = UI2.button({
    label: 'Discard',
    size: 'sm',
    variant: 'ghost',
    onClick: () => {
      const before = MD.draft()

      MD.setDraft(store.get('prompt'))

      MD.toast('Changes discarded', {
        icon: 'undo-2',
        action: { label: 'Undo', onClick: () => MD.setDraft(before) },
      })
    },
  })

  let last = null

  UI2.tooltip(save, () => ['Save', UI2.kbd('⌘S')])

  const paint = () => {
    const text = MD.draft()
    const dirty = MD.dirty()

    if (field.value !== text) field.value = text

    count.textContent = `${UI2.fmt.int(text.length)} / ${UI2.fmt.int(MD.maxPrompt)}`
    save.disabled = !dirty || !text.trim()
    reset.disabled = text === UI2.data.defaultPrompt
    discard.hidden = !dirty
    if (last === dirty) return

    const first = last === null

    last = dirty
    status.dataset.dirty = String(dirty)
    status.replaceChildren(dirty ? h('i') : icon('check'), dirty ? 'Unsaved' : 'Saved')
    if (!first)
      void UI2.animate(
        status,
        [
          { opacity: 0, transform: 'translateY(3px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 240 },
      )
  }

  field.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      MD.savePrompt()
    }
  })

  paint()
  life.on('mdDraft, prompt', paint)

  return {
    field,
    status,
    count,
    save,
    reset,
    discard,
    foot: h('div.md-foot', status, count, h('span.md-grow'), reset, discard, save),
  }
}

/* ---------- test bench ---------- */

// bench(ctx, life, { model: () => id }) -> { input, samples, dictate, run, context, output, runs }
MD.bench = (ctx, life, { model, root }) => {
  const get = () => store.get('mdBench')

  /* text in */

  const input = UI2.textarea({
    label: 'Text to clean',
    placeholder: 'Write badly, paste something, or dictate',
    value: get().input,
    onInput: (text) => MD.setInput(text),
    attrs: { class: 'textarea md-input' },
  })

  const samples = h(
    'div.md-samples',
    { role: 'group', 'aria-label': 'Samples' },
    UI2.data.promptSamples.map((sample) =>
      h(
        'button.md-sample.press',
        {
          type: 'button',
          'data-id': sample.id,
          onclick: () => {
            MD.setInput(sample.raw)
            void UI2.animate(input, [{ opacity: 0.2 }, { opacity: 1 }], { duration: 260 })
          },
        },
        sample.label,
      ),
    ),
  )

  const wave = MD.wave(18)
  const timer = h('span.num', '0:00')
  const label = h('span', 'Dictate')

  const dictate = h(
    'button.btn.md-dictate',
    { type: 'button', 'data-variant': 'outline', 'data-size': 'sm' },
    icon('mic'),
    label,
  )

  const typing = { id: 0 }
  let take = 0

  function type(text) {
    clearInterval(typing.id)

    const parts = text.split(' ')
    let at = UI2.reduced() ? parts.length : 0

    const step = () => {
      at = Math.min(parts.length, at + 1)
      MD.setInput(parts.slice(0, at).join(' '))
      if (at >= parts.length) clearInterval(typing.id)
    }

    step()
    typing.id = setInterval(step, 28)
  }

  const recorder = MD.recorder(life, {
    onTick: (seconds) => (timer.textContent = UI2.fmt.clock(Math.floor(seconds))),
    onDone: () => {
      wave.stop()
      dictate.dataset.phase = 'reading'
      dictate.replaceChildren(icon('loader-circle', { class: 'spin' }), h('span', 'Transcribing'))

      later = setTimeout(() => {
        delete dictate.dataset.phase
        dictate.replaceChildren(icon('mic'), label)

        const current = UI2.data.promptSamples.findIndex((sample) => sample.raw === get().input)

        take = (Math.max(take, current) + 1) % UI2.data.promptSamples.length

        const result = MD.transcribe(take, store.get('sttModel'))

        if (result.error)
          return MD.toast(result.error, {
            type: 'error',
            action: { label: 'Open', onClick: () => ctx.navigate('stt') },
          })

        type(result.text)
      }, 700)
    },
  })

  let later = 0

  life.add(() => {
    clearTimeout(later)
    clearInterval(typing.id)
    wave.stop()
  })

  dictate.addEventListener('click', () => {
    if (dictate.dataset.phase === 'reading') return
    if (recorder.live) return recorder.stop()

    clearInterval(typing.id)
    dictate.dataset.phase = 'live'
    timer.textContent = '0:00'

    dictate.replaceChildren(
      icon('square', { class: 'md-stop' }),
      wave.el,
      timer,
      h('span.sr-only', 'Stop'),
    )

    wave.start()
    recorder.start()
  })

  UI2.tooltip(dictate, () =>
    dictate.dataset.phase ? null : `Uses ${MD.modelOf('stt')?.name || 'your speech model'}`,
  )

  /* run */

  const run = h(
    'button.btn.md-run',
    {
      type: 'button',
      'data-variant': 'default',
      'data-size': 'sm',
      onclick: () => MD.run(model()),
    },
    icon('play'),
    h('span', 'Run'),
    h('span.md-keys', '⌘↵'),
  )

  const context = h('div.md-context')

  root.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      MD.run(model())
    }
  })

  const dictionary = h('button.md-link', {
    type: 'button',
    onclick: () => ctx.navigate('dictionary'),
  })

  function paintContext() {
    const now = MD.resolve(model())
    const n = store.get('dictionary').length
    const using = now && now.id !== store.get('cleanupModel')

    dictionary.textContent = `${n} dictionary word${n === 1 ? '' : 's'}`

    context.replaceChildren(
      ...[
        now ? UI2.logo(now.logo) : icon('wand-sparkles'),
        h(
          'span.md-context-model.truncate',
          now ? now.name : 'No model',
          using ? ' (not in use)' : '',
        ),
        h(
          'span.md-context-rest',
          '· ',
          h(
            'span',
            { class: MD.dirty() ? 'md-strong' : '' },
            MD.dirty() ? 'draft prompt' : 'saved prompt',
          ),
          n > 0 && ' · ',
          n > 0 && dictionary,
        ),
      ].filter(Boolean),
    )
  }

  /* text out */

  const output = h('div.md-output', {
    role: 'region',
    'aria-label': 'Result',
    'aria-live': 'polite',
  })

  let drawn = null

  const against = (bench, shown) =>
    bench.runs.find((item) => item.id === bench.against && item.id !== shown.id && !item.error)

  function paintOutput() {
    const bench = get()
    const shown = bench.runs.find((item) => item.id === bench.shown)
    const stale = shown && !bench.running ? MD.stale(shown, model()) : ''

    const id = bench.running
      ? `run${bench.running.id}`
      : `${shown?.id}|${bench.against}|${stale}|${bench.runs.length}`

    if (id === drawn) return

    const fresh = drawn?.startsWith('run')

    drawn = id

    output.dataset.state = bench.running
      ? 'running'
      : !shown
        ? 'empty'
        : shown.error
          ? 'error'
          : 'done'

    output.toggleAttribute('data-stale', Boolean(stale))

    if (bench.running) {
      const name = MD.resolve(bench.running.model)?.name || 'The model'

      output.replaceChildren(
        h('div.md-out-head', h('span.text-shimmer', `${name} is cleaning`)),
        h(
          'div.md-out-body',
          [88, 96, 61].map((width) => UI2.skeleton(`${width}%`, 11)),
        ),
      )

      return
    }
    if (!shown) {
      output.replaceChildren(
        h('div.md-out-empty', icon('wand-sparkles'), h('span', 'The cleaned text shows here')),
      )

      return
    }

    const other = against(bench, shown)

    const staleBar =
      stale &&
      h(
        'div.md-stale',
        icon('history'),
        h('span', stale, ' after this run'),
        UI2.button({
          label: 'Run again',
          size: 'xs',
          variant: 'secondary',
          onClick: () => MD.run(model()),
        }),
      )

    if (shown.error) {
      output.replaceChildren(
        ...[
          h(
            'div.md-out-head',
            h('span.md-out-title.md-bad', icon('circle-alert'), 'Failed'),
            h('span.md-grow'),
          ),
          h(
            'div.md-out-body',
            h('p.md-error-title', shown.error.title),
            h('p.muted', shown.error.detail),
          ),
          h(
            'div.md-out-foot',
            h('span', `Run ${shown.id}`),
            h('span', MD.resolve(shown.model)?.name),
            h('span.md-grow'),
            UI2.button({
              label: 'Try again',
              size: 'xs',
              variant: 'secondary',
              onClick: () => MD.run(model()),
            }),
          ),
        ].filter(Boolean),
      )
    } else {
      const text = MD.diffNode(other ? other.output : shown.input, shown.output)

      const pick = h(
        'button.md-link.md-against',
        { type: 'button' },
        `Changes from ${other ? `run ${other.id}` : 'the text'}`,
        icon('chevron-down'),
      )

      pick.addEventListener('click', () =>
        UI2.menu(
          pick,
          [
            { heading: 'Show changes from' },
            {
              label: 'The text',
              icon: 'text',
              hint: other ? '' : '✓',
              onSelect: () => MD.setAgainst('input'),
            },
            ...bench.runs
              .filter((item) => item.id !== shown.id && !item.error)
              .map((item) => ({
                label: `Run ${item.id}`,
                description: `${MD.promptName(item.prompt)}, ${MD.resolve(item.model).name}`,
                icon: UI2.logo(MD.resolve(item.model).logo),
                hint: other?.id === item.id ? '✓' : '',
                onSelect: () => MD.setAgainst(item.id),
              })),
          ],
          { align: 'end' },
        ),
      )

      const facts = [
        [MD.seconds(shown.ms), 'Latency'],
        [
          `${UI2.fmt.int(shown.tokensIn)} in · ${UI2.fmt.int(shown.tokensOut)} out`,
          'Tokens sent and received',
        ],
        [
          shown.cost === null ? 'no price' : shown.cost === 0 ? 'free' : UI2.fmt.usd(shown.cost),
          'Cost of this run',
        ],
      ]

      output.replaceChildren(
        ...[
          h(
            'div.md-out-head',
            h('span.md-out-title', bench.runs.length > 1 ? `Run ${shown.id}` : 'Result'),
            h('span.md-grow'),
            pick,
            UI2.copyButton(() => shown.output, { label: 'Copy the result' }),
          ),
          staleBar,
          h('div.md-out-body', text),
          h(
            'div.md-out-foot.num',
            facts.map(([value, tip]) => UI2.tooltip(h('span', value), tip)),
          ),
        ].filter(Boolean),
      )

      if (fresh) {
        const words = [...text.children].slice(0, 60)

        words.forEach((word, index) => {
          void UI2.animate(
            word,
            [
              { opacity: 0, filter: 'blur(4px)' },
              { opacity: 1, filter: 'none' },
            ],
            { duration: 320, delay: Math.min(index * 14, 260), fill: 'backwards' },
          )
        })
      }
    }
  }

  /* runs */

  const runs = h('div.md-runs', { role: 'radiogroup', 'aria-label': 'Last runs' })
  let runsKey = ''

  function paintRuns() {
    const bench = get()
    const draft = MD.draft()
    const key = `${bench.runs.map((item) => item.id).join()}|${bench.shown}|${store.get('prompt')}|${bench.runs.map((item) => item.prompt === draft).join()}`

    if (key === runsKey) return

    const added =
      runsKey &&
      bench.runs[0] &&
      !runsKey.startsWith(`${bench.runs[0].id},`) &&
      !runsKey.startsWith(`${bench.runs[0].id}|`)

    runsKey = key

    const rows = bench.runs.map((item) => {
      const used = MD.resolve(item.model)
      const on = item.id === bench.shown

      const pick = h('button.md-pick', {
        type: 'button',
        role: 'radio',
        'aria-checked': String(on),
        tabindex: on ? '0' : '-1',
        'aria-label': `Run ${item.id}, ${MD.promptName(item.prompt)}, ${used?.name}`,
        onclick: () => MD.showRun(item.id),
      })

      return h(
        'div.md-runrow',
        { 'data-key': `run${item.id}`, 'data-on': on || undefined },
        pick,
        h('span.md-runid.num', String(item.id)),
        UI2.logo(used?.logo || 'generic'),
        h(
          'span.md-runname',
          h('span', MD.promptName(item.prompt)),
          h('span.md-runmodel.truncate', used?.name),
        ),
        item.prompt !== draft &&
          UI2.button({
            label: 'Use prompt',
            size: 'xs',
            variant: 'ghost',
            class: 'md-useprompt',
            tooltip: item.prompt.length > 180 ? `${item.prompt.slice(0, 180)}…` : item.prompt,
            onClick: () => {
              MD.setDraft(item.prompt)

              MD.toast(`The editor shows the prompt of run ${item.id}`, {
                icon: 'undo-2',
                action: { label: 'Undo', onClick: () => MD.setDraft(draft) },
              })
            },
          }),
        h('span.num.md-runfact', item.error ? h('span.md-bad', 'Failed') : MD.seconds(item.ms)),
        h(
          'span.num.md-runfact.md-runcost',
          item.error || item.cost === null ? '—' : UI2.fmt.usd(item.cost),
        ),
      )
    })

    const change = () => runs.replaceChildren(...rows)

    if (added) UI2.flip(runs, change)
    else change()
  }

  runs.addEventListener('keydown', (event) => {
    const picks = [...runs.querySelectorAll('.md-pick')]
    const at = picks.indexOf(document.activeElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1 }[event.key]

    if (at < 0 || to === undefined || !picks[to]) return

    event.preventDefault()
    picks[to].click()
    runs.querySelectorAll('.md-pick')[to].focus()
  })

  const runsBox = h('div.md-runsbox', { hidden: true }, h('div.md-sub', 'Last runs'), runs)

  function paint() {
    const bench = get()

    if (input.value !== bench.input) input.value = bench.input

    const sample = UI2.data.promptSamples.find((item) => item.raw === bench.input)

    for (const chip of samples.children)
      chip.setAttribute('aria-pressed', String(chip.dataset.id === sample?.id))

    run.disabled = Boolean(bench.running) || !bench.input.trim() || !MD.draft().trim()
    run.querySelector('span').textContent = bench.running ? 'Running' : 'Run'
    paintContext()

    const wasRunning = output.dataset.state === 'running'

    paintOutput()
    if (output.dataset.state !== 'running' && wasRunning)
      output.scrollIntoView({ block: 'nearest', behavior: UI2.reduced() ? 'auto' : 'smooth' })

    paintRuns()
    void UI2.collapse(runsBox, bench.runs.length > 1)
  }

  paint()
  life.on('mdBench, mdDraft, prompt, cleanupModel, cleanupKey, dictionary', paint)

  return { input, samples, dictate, run, context, output, runs: runsBox, paint }
}

/* ---------- speech: try it ---------- */

// Dictate once, read the transcript, then read the same recording with another model.
MD.tryIt = (ctx, life, { model }) => {
  const get = () => store.get('mdTakes')
  const set = (change) => store.set('mdTakes', (now) => ({ ...now, ...change }))
  const wave = MD.wave(40)
  const timer = h('span.num.md-timer', '0:00')
  const button = h('button.btn.md-record', { type: 'button', 'data-variant': 'default' })

  const again = UI2.button({
    label: 'Read it again',
    icon: 'rotate-cw',
    variant: 'outline',
    onClick: () => transcribe(get().recording),
  })

  const hint = h('span.md-record-hint')
  const stage = h('div.md-stage', button, h('div.md-stage-wave', wave.el, hint), timer)
  const takes = h('div.md-takes')
  const againBox = h('div.md-again', again)
  let phase = 'idle'
  let wait = 0

  const recorder = MD.recorder(life, {
    onTick: (seconds) => (timer.textContent = UI2.fmt.clock(Math.floor(seconds))),
    onDone: () => {
      wave.stop()

      const next =
        get().recording === null ? 0 : (get().recording + 1) % UI2.data.promptSamples.length

      transcribe(next)
    },
  })

  function transcribe(recording) {
    const id = model()

    phase = 'reading'
    set({ recording })
    paint()

    const result = MD.transcribe(recording, id)

    wait = setTimeout(
      () => {
        phase = 'idle'

        const now = get()

        set({
          next: now.next + 1,
          list: [{ id: now.next, recording, model: id, ...result }, ...now.list].slice(0, 5),
        })
      },
      result.error ? 500 : Math.min(1300, result.ms),
    )
  }

  life.add(() => {
    clearTimeout(wait)
    wave.stop()
  })

  button.addEventListener('click', () => {
    if (phase === 'reading') return
    if (recorder.live) return recorder.stop()

    phase = 'live'
    timer.textContent = '0:00'
    wave.start()
    recorder.start()
    paint()
  })

  let takesKey = null

  function paintTakes() {
    const { list } = get()
    const key = `${list.map((item) => item.id).join()}|${phase === 'reading'}`

    if (key === takesKey) return

    const animate = takesKey !== null

    takesKey = key

    const rows = list.map((item, index) => {
      const used = MD.resolve(item.model)

      const older = list
        .slice(index + 1)
        .find((other) => other.recording === item.recording && !other.error)

      return h(
        'div.md-take',
        { 'data-key': `take${item.id}` },
        h(
          'div.md-take-head',
          UI2.logo(used?.logo || 'generic'),
          h('b.truncate', used?.name || 'No model'),
          h('span.md-grow'),
          item.error ? null : h('span.num.muted', `${item.seconds} s audio`),
          item.error ? null : h('span.num.muted', MD.seconds(item.ms)),
          item.error
            ? null
            : h('span.num.muted', item.cost === null ? 'no price' : UI2.fmt.usd(item.cost)),
          item.error
            ? null
            : UI2.copyButton(item.text, { label: 'Copy the transcript', size: 'icon-xs' }),
        ),
        item.error
          ? h('p.md-bad', item.error)
          : older
            ? MD.diffNode(older.text, item.text)
            : h('p.md-out', item.text),
      )
    })

    if (phase === 'reading')
      rows.unshift(
        h(
          'div.md-take',
          { 'data-key': 'pending' },
          h(
            'div.md-take-head',
            UI2.logo(MD.resolve(model())?.logo || 'generic'),
            h('b.text-shimmer', `${MD.resolve(model())?.name || 'The model'} is reading`),
          ),
          h('div.md-take-wait', UI2.skeleton('92%', 11), UI2.skeleton('58%', 11)),
        ),
      )

    if (!rows.length)
      rows.push(h('div.md-out-empty', icon('audio-lines'), h('span', 'The transcript shows here')))

    const change = () => takes.replaceChildren(...rows)

    if (animate) UI2.flip(takes, change)
    else change()
  }

  function paint() {
    const live = recorder.live
    const last = get().list[0]
    const id = model()

    if (phase === 'live' && !live) phase = 'idle'

    stage.dataset.phase = phase
    timer.hidden = !live

    button.replaceChildren(
      icon(live ? 'square' : phase === 'reading' ? 'loader-circle' : 'mic', {
        class: live ? 'md-stop' : phase === 'reading' ? 'spin' : '',
      }),
      live ? 'Stop' : phase === 'reading' ? 'Reading' : 'Dictate',
    )

    button.disabled = phase === 'reading'
    again.hidden = live || phase === 'reading' || get().recording === null || last?.model === id
    again.lastChild.textContent = `Read it again with ${MD.resolve(id)?.name || 'this model'}`
    againBox.hidden = again.hidden
    hint.textContent = phase === 'idle' && !live ? 'Say anything. Nothing is pasted.' : ''
    wave.el.hidden = !hint.hidden && Boolean(hint.textContent)
    paintTakes()
  }

  paint()
  life.on('mdTakes, sttModel, sttKey', paint)

  return { stage, again: againBox, takes, paint }
}

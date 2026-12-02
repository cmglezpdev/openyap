// State, mock listings, prices and the mock cleanup engine shared by the three variants. Private to pages/models.
const { h, icon, store } = UI2
const D = UI2.data
const MD = (UI2.md = {})

D.defaults = {
  sttModel: 'openai/gpt-4o-mini-transcribe',
  cleanupModel: 'google/gemini-2.5-flash-lite',
  ...D.defaults,
}

// Own store keys. mdState is the prototype bar's state switch: ready, nokey, loading, error.
Object.assign(D, {
  mdState: 'ready',
  mdDraft: null,
  mdLast: { stt: {}, cleanup: {} },
  mdTakes: { list: [], recording: null, next: 1 },
  mdBench: {
    input: D.promptSamples[0].raw,
    runs: [],
    shown: null,
    against: 'input',
    running: null,
    next: 1,
    prompts: [],
  },
})

MD.life = () => {
  const stops = []

  return {
    on(keys, fn) {
      stops.push(store.on(keys, fn))
    },
    add(stop) {
      stops.push(stop)
    },
    end() {
      for (const stop of stops) stop()
    },
  }
}

/* ---------- roles, keys, providers ---------- */

MD.roles = {
  stt: {
    id: 'stt',
    kind: 'transcription',
    model: 'sttModel',
    key: 'sttKey',
    name: 'Speech to text',
    icon: 'audio-lines',
  },
  cleanup: {
    id: 'cleanup',
    kind: 'cleanup',
    model: 'cleanupModel',
    key: 'cleanupKey',
    name: 'Cleanup',
    icon: 'wand-sparkles',
  },
}

MD.keys = () => (store.get('mdState') === 'nokey' ? [] : store.get('keys'))
MD.keyOf = (role) => MD.keys().find((key) => key.ref === store.get(MD.roles[role].key)) || null
MD.modelOf = (role) => MD.resolve(store.get(MD.roles[role].model))
MD.host = (key) => (key.baseUrl ? key.baseUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : '')
MD.providerName = (provider) => (provider === 'gateway' ? 'Vercel AI Gateway' : 'OpenAI-compatible')
MD.providerLine = (key) => (key.provider === 'gateway' ? 'Vercel AI Gateway' : MD.host(key))

MD.providerLogo = (key) =>
  key.provider === 'gateway'
    ? 'vercel'
    : /groq/.test(key.baseUrl)
      ? 'groq'
      : /api\.openai\.com/.test(key.baseUrl)
        ? 'openai'
        : 'generic'

MD.mask = (key) => `••••${key.lastFour}`

MD.usedBy = (key) =>
  Object.values(MD.roles).filter((role) => store.get(role.key) === key.ref && MD.keys().length)

MD.rel = (iso) => {
  if (!iso) return 'Never used'

  const days = Math.round(
    (UI2.date.parse(UI2.date.today()) - UI2.date.parse(iso.slice(0, 10))) / 864e5,
  )

  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 14) return `${days} days ago`

  return UI2.fmt.date(iso)
}

MD.urlError = (value) => {
  let url

  try {
    url = new URL(value.trim())
  } catch {
    return 'Enter a full URL, like https://api.openai.com/v1'
  }

  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)

  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))
    return 'Use https. http works only for this Mac.'
  if (url.username || url.search || url.hash) return 'Remove the credentials, query or fragment'

  return ''
}

/* ---------- models ---------- */

const gateway = (kind) => D.models.filter((model) => model.role === kind)

const guesses = [
  [/whisper|gpt|^o\d/, 'openai'],
  [/llama/, 'meta'],
  [/qwen/, 'alibaba'],
  [/kimi/, 'moonshotai'],
  [/gemma|gemini/, 'google'],
  [/mistral|voxtral|mixtral/, 'mistral'],
  [/claude/, 'anthropic'],
  [/deepseek/, 'deepseek'],
]

const labOf = (id) => {
  const prefix = id.includes('/')
    ? id.split('/')[0].toLowerCase().replace('qwen', 'alibaba').replace('meta-llama', 'meta')
    : ''

  if (prefix && D.hasLogo(prefix)) return prefix

  return (guesses.find(([test]) => test.test(id.toLowerCase())) || [null, 'generic'])[1]
}

const plain = (id, name, more) => {
  const lab = labOf(id)

  return {
    id,
    name: name || id,
    lab,
    labName:
      lab === 'generic' ? 'Other' : D.labNames[lab === 'moonshotai' ? 'moonshot' : lab] || lab,
    logo: lab,
    role: 'unknown',
    priceIn: null,
    priceOut: null,
    pricePerMinute: null,
    priceUnit: 'not listed',
    estimated: false,
    realtime: false,
    context: null,
    released: null,
    description: '',
    tags: [],
    ...more,
  }
}

const servers = {
  'api.groq.com': [
    plain('whisper-large-v3-turbo'),
    plain('whisper-large-v3'),
    plain('llama-3.3-70b-versatile'),
    plain('llama-3.1-8b-instant'),
    plain('meta-llama/llama-4-scout-17b-16e-instruct'),
    plain('openai/gpt-oss-120b'),
    plain('openai/gpt-oss-20b'),
    plain('qwen/qwen3-32b'),
    plain('moonshotai/kimi-k2-instruct'),
  ],
  'api.openai.com': [
    plain('gpt-4o-mini-transcribe'),
    plain('gpt-4o-transcribe'),
    plain('whisper-1'),
    plain('gpt-5.4-mini'),
    plain('gpt-5.4-nano'),
    plain('gpt-4.1-mini'),
  ],
}

const served = Object.values(servers).flat()
const real = UI2.model

MD.resolve = (id) =>
  id
    ? real(id) || served.find((model) => model.id === id) || plain(id, null, { custom: true })
    : null

// The shell names the model in use with UI2.model, which knows only gateway ids.
UI2.model = (id) =>
  real(id) ||
  served.find((model) => model.id === id) ||
  (id && [store.get('sttModel'), store.get('cleanupModel')].includes(id)
    ? MD.resolve(id)
    : undefined)

MD.likely = (role, model) =>
  /whisper|transcri|parakeet|voxtral|scribe|stt/i.test(model.id) === (role === 'stt')

const loaded = new Set()

// What the list shows for a role: { status: ready | loading | error, key, models, live, unknown, error }
MD.source = (role, life) => {
  const watchers = []
  let timer = 0
  const source = { onChange: (fn) => watchers.push(fn), refresh: () => load(true) }

  function finish(next) {
    Object.assign(
      source,
      { status: 'ready', models: [], live: [], unknown: false, error: '', fresh: false },
      next,
    )

    for (const fn of watchers) fn()
  }

  function load(force) {
    clearTimeout(timer)

    const key = MD.keyOf(role)
    const state = store.get('mdState')

    source.key = key
    source.provider = key?.provider || 'gateway'

    if (state === 'loading') return finish({ status: 'loading' })

    const id = key?.ref || 'public'

    if (!force && loaded.has(id) && state === 'ready') return finish(result(key, state))
    if (!watchers.length && !force && source.provider === 'gateway') {
      loaded.add(id)

      return finish(result(key, state))
    }

    finish({ status: 'loading' })

    timer = setTimeout(() => {
      loaded.add(id)
      finish({ ...result(key, state), fresh: true })
    }, 750)
  }

  function result(key, state) {
    const kind = MD.roles[role].kind

    if (state === 'error')
      return {
        status: 'error',
        error: `${key ? MD.providerLine(key) : 'Vercel AI Gateway'} did not answer in 10 seconds.`,
      }

    if (!key || key.provider === 'gateway') {
      const all = gateway(kind)

      return { models: all.filter((m) => !m.realtime), live: all.filter((m) => m.realtime) }
    }

    const host = MD.host(key)

    if (servers[host]) return { models: servers[host], unknown: true }
    if (/^(localhost|127\.|\[::1\])/.test(host))
      return {
        status: 'error',
        unknown: true,
        error: `Nothing is listening on ${host}. Start the server, or type the model id.`,
      }

    return {
      status: 'error',
      unknown: true,
      error: `${host} has no model list (404). Type the model id.`,
    }
  }

  life.on(`${MD.roles[role].key}, keys, mdState`, () => {
    if (MD.keyOf(role)?.ref !== source.key?.ref || store.get('mdState') !== source.state)
      load(false)

    source.state = store.get('mdState')
  })

  life.add(() => clearTimeout(timer))
  source.state = store.get('mdState')
  load(false)

  return source
}

/* ---------- the user's own month, prices ---------- */

const since = UI2.date.add(UI2.date.today(), -29)
const month = D.requests.filter((row) => row.createdAt.slice(0, 10) >= since)
const sum = (rows, field) => rows.reduce((total, row) => total + (row[field] || 0), 0)
const spoken = month.filter((row) => row.kind === 'transcription')
const edited = month.filter((row) => row.kind === 'cleanup')

MD.month = {
  dictations: spoken.length,
  minutes: sum(spoken, 'audioSeconds') / 60,
  cleanups: edited.length,
  tokensIn: sum(edited, 'inputTokens'),
  tokensOut: sum(edited, 'outputTokens'),
}

const times = new Map()

for (const row of D.requests) {
  if (!times.has(row.model)) times.set(row.model, [])

  times.get(row.model).push(row.elapsedMs)
}

// Your own median for a model you have used: { count, ms }
MD.yours = (id) => {
  const list = times.get(id)

  if (!list) return null

  const sorted = [...list].sort((a, b) => a - b)

  return { count: list.length, ms: sorted[sorted.length >> 1] }
}

MD.seconds = (ms) => `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`

const trimmed = (value) => {
  if (value === 0) return '$0'
  if (value >= 1) return `$${value.toFixed(2)}`

  const text = value.toFixed(3)

  return `$${text.endsWith('0') ? text.slice(0, -1) : text}`
}

MD.perMillion = (value) => (value === null ? null : trimmed(value))

MD.perMinute = (model) =>
  model.pricePerMinute === null
    ? null
    : `${model.estimated ? '~' : ''}$${model.pricePerMinute.toFixed(4)}`

// Price of one month like the user's last 30 days, in USD, or null.
MD.monthly = (role, model) => {
  if (!model) return null
  if (role === 'stt')
    return model.pricePerMinute === null ? null : model.pricePerMinute * MD.month.minutes
  if (model.priceIn === null) return null

  return (model.priceIn * MD.month.tokensIn + model.priceOut * MD.month.tokensOut) / 1e6
}

MD.money = (value) =>
  value === null
    ? null
    : value === 0
      ? '$0'
      : value < 0.00995
        ? `$${Number(value.toPrecision(2))}`
        : `$${value.toFixed(2)}`

MD.money4 = (value) =>
  value === null
    ? null
    : value === 0
      ? '$0'
      : value < 1
        ? `$${value.toFixed(4)}`
        : `$${value.toFixed(2)}`

MD.priceLine = (role, model) => {
  if (!model) return ''
  if (role === 'stt')
    return model.pricePerMinute === null ? 'No price listed' : `${MD.perMinute(model)} per minute`
  if (model.priceIn === null) return 'No price listed'
  if (model.priceIn + model.priceOut === 0) return 'Free'

  return `${MD.perMillion(model.priceIn)} in · ${MD.perMillion(model.priceOut)} out per 1M`
}

MD.context = (value) =>
  value === null
    ? null
    : value >= 1e6
      ? `${Number((value / 1e6).toFixed(2))}M`
      : `${Math.round(value / 1000)}K`

MD.releasedShort = (iso) =>
  iso ? UI2.date.parse(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : null

// Tags that the data supports. Cheapest is for the user's own mix of input and output.
MD.tags = (role, models) => {
  const tags = new Map()

  const paid = models
    .filter((m) => MD.monthly(role, m) > 0)
    .sort((a, b) => MD.monthly(role, a) - MD.monthly(role, b))

  const used = models
    .map((m) => [m, MD.yours(m.id)])
    .filter(([, stat]) => stat && stat.count >= 20)
    .sort((a, b) => a[1].ms - b[1].ms)

  const add = (model, tag) => tags.set(model.id, [...(tags.get(model.id) || []), tag])

  if (paid.length > 2)
    add(paid[0], {
      label: 'Cheapest',
      icon: 'circle-dollar-sign',
      tip: 'Lowest paid price for your last 30 days',
    })
  if (used.length > 1)
    add(used[0][0], {
      label: 'Your fastest',
      icon: 'zap',
      tip: `Median ${MD.seconds(used[0][1].ms)} over your ${used[0][1].count} requests, the fastest of the ${used.length} you have used`,
    })

  return tags
}

MD.sorts = [
  { value: 'lab', label: 'By lab', icon: 'boxes' },
  { value: 'price', label: 'Lowest price', icon: 'circle-dollar-sign' },
  { value: 'new', label: 'Newest', icon: 'sparkles' },
  { value: 'name', label: 'By name', icon: 'type' },
]

MD.sorted = (role, models, sort, first) => {
  const by = {
    lab: (a, b) =>
      (b.lab === first) - (a.lab === first) ||
      a.labName.localeCompare(b.labName) ||
      (b.released || '').localeCompare(a.released || ''),
    name: (a, b) => a.name.localeCompare(b.name),
    new: (a, b) =>
      (b.released || '').localeCompare(a.released || '') || a.name.localeCompare(b.name),
    price: (a, b) =>
      (MD.monthly(role, a) ?? 1e9) - (MD.monthly(role, b) ?? 1e9) || a.name.localeCompare(b.name),
  }

  return [...models].sort(by[sort])
}

// One filter per list: { q, labs, sort }, with a list of matches.
MD.filter = (role, source, sort = 'lab') => {
  const watchers = []
  // The lab in use comes first when the page opens, and stays there after a choice.
  const first = MD.modelOf(role)?.lab

  const filter = {
    q: '',
    labs: new Set(),
    sort,
    onChange: (fn) => watchers.push(fn),
    set(patch) {
      Object.assign(filter, patch)
      for (const fn of watchers) fn()
    },
    toggle(lab) {
      const labs = new Set(filter.labs)

      if (!labs.delete(lab)) labs.add(lab)

      filter.set({ labs })
    },
    clear: () => filter.set({ q: '', labs: new Set() }),
    active: () => Boolean(filter.q.trim() || filter.labs.size),
    labList() {
      const labs = new Map()

      for (const model of source.models) {
        const entry = labs.get(model.lab) || {
          id: model.lab,
          name: model.labName,
          logo: model.logo,
          count: 0,
        }

        entry.count += 1
        labs.set(model.lab, entry)
      }

      return [...labs.values()].sort((a, b) => a.name.localeCompare(b.name))
    },
    matches(models = source.models) {
      const words = filter.q.toLowerCase().split(/\s+/).filter(Boolean)

      const found = models.filter(
        (model) =>
          (!filter.labs.size || filter.labs.has(model.lab)) &&
          words.every((word) =>
            `${model.name} ${model.id} ${model.labName}`.toLowerCase().includes(word),
          ),
      )

      return MD.sorted(role, found, filter.sort, first)
    },
    // An id the list does not have, but that the user may want to use.
    typed() {
      const id = filter.q.trim()

      return id.length > 2 && !/\s/.test(id) && !source.models.some((model) => model.id === id)
        ? id
        : ''
    },
  }

  source.onChange(() => {
    const labs = new Set(source.models.map((model) => model.lab))

    filter.labs = new Set([...filter.labs].filter((lab) => labs.has(lab)))
    for (const fn of watchers) fn()
  })

  return filter
}

/* ---------- choosing, with undo ---------- */

let lastToast = null

MD.toast = (text, options = {}) => {
  const mark = options.logo && h('i.md-toast-logo', UI2.logo(options.logo))

  lastToast?.close()
  lastToast = UI2.toast(text, { ...options, icon: mark || options.icon })
}

MD.choose = (role, id) => {
  const { model: field, key, name } = MD.roles[role]
  const before = store.get(field)

  if (before === id) return

  const last = store.get('mdLast')
  const ref = store.get(key)

  store.set(field, id)
  if (ref) store.set('mdLast', { ...last, [role]: { ...last[role], [ref]: id } })

  const model = MD.resolve(id)

  MD.toast(`${name} uses ${model.name}`, {
    logo: model.logo,
    action: { label: 'Undo', onClick: () => store.set(field, before) },
  })
}

// Choosing a key of the same server keeps the model. Another server starts from the last model used with it.
MD.useKey = (role, ref, quiet) => {
  const { model: field, key: keyField, name } = MD.roles[role]
  const before = { key: store.get(keyField), model: store.get(field) }

  if (before.key === ref) return

  const from = store.get('keys').find((key) => key.ref === before.key)
  const to = store.get('keys').find((key) => key.ref === ref)
  const same = !from || (from.provider === to.provider && from.baseUrl === to.baseUrl)
  const last = store.get('mdLast')

  if (before.key && before.model)
    store.set('mdLast', { ...last, [role]: { ...last[role], [before.key]: before.model } })

  store.set(keyField, ref)
  if (!same) store.set(field, store.get('mdLast')[role][ref] || null)
  if (quiet) return

  MD.toast(`${name} uses ${to.name}`, {
    logo: MD.providerLogo(to),
    action: {
      label: 'Undo',
      onClick: () => {
        store.set(keyField, before.key)
        store.set(field, before.model)
      },
    },
  })
}

MD.addKey = ({ name, provider, baseUrl, secret }) => {
  const key = {
    ref: `new-${store.get('keys').length}-${name}`,
    name: name.trim(),
    provider,
    baseUrl: provider === 'gateway' ? null : baseUrl.trim().replace(/\/+$/, ''),
    lastFour: secret.trim().slice(-4),
    createdAt: `${UI2.date.today()}T12:00:00.000Z`,
    lastUsed: null,
  }

  if (store.get('mdState') === 'nokey') {
    store.set('keys', [key])
    store.set('mdState', 'ready')
  } else store.set('keys', [...store.get('keys'), key])

  return key
}

/* ---------- prompt ---------- */

MD.maxPrompt = 20000
MD.draft = () => store.get('mdDraft') ?? store.get('prompt')
MD.dirty = () => MD.draft() !== store.get('prompt')
MD.setDraft = (text) => store.set('mdDraft', text === store.get('prompt') ? null : text)

MD.savePrompt = () => {
  if (!MD.dirty() || !MD.draft().trim()) return

  const text = MD.draft().trim()

  store.set('prompt', text)
  store.set('mdDraft', null)
}

MD.resetPrompt = () => {
  const before = MD.draft()

  if (before === D.defaultPrompt) return

  MD.setDraft(D.defaultPrompt)

  MD.toast('The editor shows the default prompt', {
    icon: 'rotate-ccw',
    action: { label: 'Undo', onClick: () => MD.setDraft(before) },
  })
}

// Names a prompt for the runs: saved, default, or the number of the draft.
MD.promptName = (prompt) => {
  if (prompt === store.get('prompt')) return 'Saved prompt'
  if (prompt === D.defaultPrompt) return 'Default prompt'

  const drafts = store
    .get('mdBench')
    .prompts.filter((text) => text !== store.get('prompt') && text !== D.defaultPrompt)

  const at = drafts.indexOf(prompt)

  return at < 0 ? 'Draft' : `Draft ${at + 1}`
}

/* ---------- mock models ---------- */

const bare = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '')

const norm = (text) =>
  bare(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const hash = (text) => {
  let value = 2166136261

  for (const char of text) value = Math.imul(value ^ char.codePointAt(0), 16777619)

  return value >>> 0
}

const translations = {
  'es-standup': {
    en: "Yesterday I finished the analytics page, and today I'm starting on the dictionary, but I'm not sure whether to use TanStack Table or build it by hand.",
  },
  'en-bug': {
    es: 'La píldora se queda atascada después de mantener pulsada la tecla Opción derecha unos dos segundos y soltarla. Solo ocurre en macOS cuando Spotify está sonando.',
  },
  'es-mensaje': {
    en: "Hi Yadira, I'm writing to confirm the meeting on Thursday at 3 in the afternoon. If that doesn't work for you, let me know and we'll move it to Friday morning.",
  },
  'en-commit': {
    es: 'Corrige la vinculación de claves para que una clave añadida para Vercel Gateway no pueda usarse con otra URL base, y añade una prueba.',
  },
  'mix-spanglish': {
    en: 'I need you to review the dashboard pull request, because the Vercel build fails with a TypeScript error in the table component.',
    es: 'Necesito que revises la solicitud de cambios del panel, porque la compilación en Vercel falla con un error de TypeScript en el componente de la tabla.',
  },
}

const words = {
  en: {
    hola: 'hello',
    yo: 'I',
    necesito: 'I need',
    que: 'that',
    el: 'the',
    la: 'the',
    los: 'the',
    las: 'the',
    un: 'a',
    una: 'a',
    para: 'to',
    con: 'with',
    y: 'and',
    o: 'or',
    pero: 'but',
    porque: 'because',
    hoy: 'today',
    ayer: 'yesterday',
    mañana: 'tomorrow',
    reunión: 'meeting',
    gracias: 'thanks',
    por: 'for',
    favor: 'please',
    si: 'if',
    no: 'not',
    de: 'of',
    en: 'in',
    mi: 'my',
    tu: 'your',
    es: 'is',
    está: 'is',
    quiero: 'I want',
    voy: "I'm going",
    a: 'to',
    hacer: 'do',
    esto: 'this',
    correo: 'email',
    documento: 'document',
    equipo: 'team',
  },
  es: {
    hello: 'hola',
    hi: 'hola',
    i: 'yo',
    need: 'necesito',
    the: 'el',
    a: 'un',
    to: 'a',
    with: 'con',
    and: 'y',
    or: 'o',
    but: 'pero',
    because: 'porque',
    today: 'hoy',
    yesterday: 'ayer',
    tomorrow: 'mañana',
    meeting: 'reunión',
    thanks: 'gracias',
    please: 'por favor',
    if: 'si',
    not: 'no',
    of: 'de',
    in: 'en',
    my: 'mi',
    your: 'tu',
    is: 'es',
    want: 'quiero',
    this: 'esto',
    email: 'correo',
    document: 'documento',
    team: 'equipo',
    we: 'nosotros',
    you: 'tú',
    it: 'eso',
    for: 'para',
  },
}

const accents = {
  pagina: 'página',
  analitica: 'analítica',
  reunion: 'reunión',
  manana: 'mañana',
  tambien: 'también',
  dia: 'día',
  dias: 'días',
  aqui: 'aquí',
  asi: 'así',
  despues: 'después',
  numero: 'número',
  codigo: 'código',
  ultima: 'última',
  ultimo: 'último',
  facil: 'fácil',
  dificil: 'difícil',
  version: 'versión',
  configuracion: 'configuración',
  sesion: 'sesión',
  produccion: 'producción',
  podria: 'podría',
  deberia: 'debería',
  esta: 'está',
  estan: 'están',
  mas: 'más',
  quiza: 'quizá',
  rapido: 'rápido',
}

const contractions = {
  dont: "don't",
  cant: "can't",
  wont: "won't",
  im: "I'm",
  ive: "I've",
  didnt: "didn't",
  doesnt: "doesn't",
  isnt: "isn't",
  thats: "that's",
  lets: "let's",
  couldnt: "couldn't",
  shouldnt: "shouldn't",
  youre: "you're",
}

const spanish = (text) => {
  const found = norm(text)
    .split(' ')
    .filter((word) =>
      /^(el|la|los|las|que|y|de|para|con|por|no|es|un|una|lo|se|pero|hoy|ayer|necesito|esta|hola)$/.test(
        word,
      ),
    ).length

  return found / Math.max(1, norm(text).split(' ').length) > 0.16
}

const upperFirst = (text) =>
  text.replace(/^([^\p{L}\p{N}]*)(\p{L})/u, (_, lead, letter) => lead + letter.toUpperCase())

function rules(input) {
  let text = ` ${input.trim().replace(/\s+/g, ' ')} `
  const es = spanish(input)

  text = text.replace(
    / (u+m+|u+h+|e+h+|eh+m+|mm+|hmm+|you know|i mean|o sea|este eh)(?=[ ,.])/gi,
    '',
  )

  text = text.replace(/ ((?:\p{L}+ ){0,2}\p{L}+)( \1)+(?= )/giu, ' $1')
  text = text.replace(/^ (so|bueno|okay so|ok so|well|pues)(?= )/i, '')

  text = text.replace(/\p{L}+/gu, (word) => {
    const low = word.toLowerCase()

    if (es && accents[low]) return accents[low]
    if (!es && contractions[low]) return contractions[low]

    return !es && low === 'i' ? 'I' : word
  })

  text = text
    .replace(/ ?,? (pero|porque|aunque|but|because|although)(?= )/gi, es ? ', $1' : ' $1')
    .trim()

  for (const entry of [...store.get('dictionary')].sort((a, b) => b.length - a.length)) {
    const pattern = entry
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .split(/[\s/]+/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[ /]?')

    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'giu'), entry)
  }

  const asks =
    /^(que|como|cuando|donde|quien|cual|puedes|podrias|what|how|when|where|who|which|can|could|would|should|is|are|do|does|why) /i.test(
      bare(text),
    )

  if (!/[.!?…]$/.test(text)) text += asks ? '?' : '.'
  if (asks && es && !text.startsWith('¿')) text = `¿${text}`

  return text.replace(
    /(^|[.!?]\s+)([¿¡]?)(\p{L})/gu,
    (_, start, mark, letter) => start + mark + letter.toUpperCase(),
  )
}

// True when the prompt asks for something and does not ask to avoid it.
function asks(prompt, test) {
  const match = bare(prompt).toLowerCase().match(test)

  if (!match) return false

  return !/(\bnot\b|never|n't|avoid|without|\bno\b|sin|nunca)[^.,;]{0,22}$/.test(
    bare(prompt).toLowerCase().slice(0, match.index),
  )
}

function points(text) {
  let list = text.split(/(?<=[.!?])\s+/).filter(Boolean)

  if (list.length < 2)
    list = text
      .split(/,\s+(?:and |but |y |pero |porque |because )?|\s+(?:and|y)\s+(?=\p{L}+\s\p{L}+\s)/u)
      .filter((part) => part && part.trim())

  return list.map((part) => upperFirst(part.trim().replace(/[.,;]$/, '')))
}

function translate(text, sample, to) {
  if (sample && translations[sample.id]?.[to]) return translations[sample.id][to]
  if ((to === 'es') === spanish(text)) return text

  return upperFirst(text.replace(/[\p{L}']+/gu, (word) => words[to][word.toLowerCase()] || word))
}

function cleaned(input, prompt) {
  const sample = D.promptSamples.find((item) => norm(item.raw) === norm(input))
  const wants = (test) => asks(prompt, test)

  let text = wants(
    /clean|fix|punctuat|capitali|correct|edit|rewrite|improve|polish|format|limpia|corrig|corrige|puntua|mejora|arregla|reescribe/,
  )
    ? sample
      ? sample.clean
      : rules(input)
    : input.trim()

  if (wants(/(translat|traduc|respond|reply|answer|write|output|escrib)[^.]{0,50}(english|ingles)/))
    text = translate(text, sample, 'en')
  else if (
    wants(
      /(translat|traduc|respond|reply|answer|write|output|escrib)[^.]{0,50}(spanish|espanol|castellano)/,
    )
  )
    text = translate(text, sample, 'es')
  if (wants(/summar|shorten|as short|one sentence|resume|resumen|una frase|mas corto/)) {
    const first = text.split(/(?<=[.!?])\s+/)[0].split(', ')[0]

    text = /[.!?]$/.test(first) ? first : `${first}.`
  }
  if (wants(/formal|professional|profesional/))
    text = text
      .replace(/^(hola|hey|hi)\b,?/i, (word) =>
        /hola/i.test(word) ? 'Buenos días,' : 'Good morning,',
      )
      .replace(/\bdime\b/gi, 'hágamelo saber')
      .replace(/\bI'm\b/g, 'I am')
      .replace(/n't\b/g, ' not')
  if (wants(/friendly|casual|amable|cercano/))
    text = `${spanish(text) ? '¡Hola! ' : 'Hey! '}${text}`
  if (wants(/numbered list|numbered steps|lista numerada/))
    text = points(text)
      .map((part, index) => `${index + 1}. ${part}`)
      .join('\n')
  else if (wants(/bullet|\blist\b|checklist|vinetas|\blista\b/))
    text = points(text)
      .map((part) => `- ${part}`)
      .join('\n')
  if (wants(/e-?mail|correo electronico/))
    text = `${spanish(text) ? 'Hola,' : 'Hi,'}\n\n${text}\n\n${spanish(text) ? 'Saludos,' : 'Best,'}`
  if (wants(/emoji/)) text = `${text} ✅`
  if (/(no|without|remove( all)?|sin) (punctuation|puntuacion)/.test(bare(prompt).toLowerCase()))
    text = text.replace(/[.,;:!?¿¡]/g, '')
  if (wants(/upper ?-?case|all caps|capital letters|mayusculas/)) text = text.toUpperCase()
  else if (wants(/lower ?-?case|minusculas/)) text = text.toLowerCase()

  return text
}

const count = (text) => text.split(/\s+/).filter(Boolean).length
const roundMs = (value) => Math.round(value)

function answer({ model: id, prompt, input, keyRef, dictionary }) {
  const key = store.get('keys').find((item) => item.ref === keyRef && MD.keys().length)
  const model = MD.resolve(id)
  const fail = (title, detail, wait = 420) => ({ error: { title, detail }, wait, ms: wait })

  if (!model) return fail('No cleanup model', 'Choose a model, then run the test again.', 60)
  if (!key) return fail('No API key', 'Add or choose a key for Cleanup.', 60)
  if (store.get('mdState') === 'error')
    return fail(
      `${MD.providerLine(key)} did not answer`,
      'The request stopped after 10 seconds. In a dictation, OpenYap pastes the raw text.',
      1200,
    )
  if (key.provider !== 'gateway' && /^(localhost|127\.)/.test(MD.host(key)))
    return fail(
      `Could not reach ${MD.host(key)}`,
      'Connection refused. In a dictation, OpenYap pastes the raw text.',
    )
  if (key.provider === 'gateway' && model.custom)
    return fail('Model not found (404)', `Vercel AI Gateway has no model named ${id}.`)
  if (key.provider === 'gateway' && !real(id))
    return fail('Model not found (404)', `Vercel AI Gateway has no model named ${id}.`)

  const output = cleaned(input, prompt)

  const tokensIn =
    Math.round(prompt.length / 4) +
    62 +
    (dictionary ? Math.round(dictionary * 3.4) + 34 : 0) +
    Math.round(count(input) * 1.55)

  const tokensOut = Math.max(3, Math.round(count(output) * 1.45))
  const base = MD.yours(id)?.ms || 320 + (hash(id) % 620) + (model.priceIn || 0.3) * 90
  const ms = roundMs(base * (0.88 + (hash(id + prompt + input) % 24) / 100) + tokensOut * 3)

  return {
    output,
    tokensIn,
    tokensOut,
    ms,
    cost:
      model.priceIn === null ? null : (model.priceIn * tokensIn + model.priceOut * tokensOut) / 1e6,
    wait: Math.min(1500, Math.max(500, ms)),
  }
}

/* ---------- bench: runs ---------- */

const patch = (change) => store.set('mdBench', (bench) => ({ ...bench, ...change }))

MD.setInput = (input) => patch({ input })

MD.showRun = (id) => {
  const bench = store.get('mdBench')

  patch({ shown: id, against: String(bench.against) === String(id) ? 'input' : bench.against })
}

MD.setAgainst = (against) => patch({ against })

MD.run = (model) => {
  const bench = store.get('mdBench')
  const prompt = MD.draft()

  if (bench.running || !bench.input.trim() || !prompt.trim()) return

  const run = {
    id: bench.next,
    model,
    keyRef: store.get('cleanupKey'),
    prompt,
    input: bench.input.trim(),
    dictionary: store.get('dictionary').length,
  }

  patch({
    running: run,
    next: bench.next + 1,
    prompts: bench.prompts.includes(prompt) ? bench.prompts : [...bench.prompts, prompt],
  })

  const result = answer(run)

  setTimeout(() => {
    const now = store.get('mdBench')
    const runs = [{ ...run, ...result }, ...now.runs].slice(0, 5)

    patch({
      running: null,
      runs,
      shown: run.id,
      against: runs.some((item) => item.id === now.against) ? now.against : 'input',
    })
  }, result.wait)
}

// Why the shown run no longer matches the editor, or ''.
MD.stale = (run, model) => {
  if (run.prompt !== MD.draft()) return 'The prompt changed'
  if (run.model !== model) return 'The model changed'
  if (run.input !== store.get('mdBench').input.trim()) return 'The text changed'
  if (run.keyRef !== store.get('cleanupKey')) return 'The key changed'

  return ''
}

/* ---------- word diff ---------- */

// Words are the same when they differ only in case, accents or punctuation.
MD.diff = (before, after) => {
  const a = before.match(/\n|[^\s]+/g) || []
  const b = after.match(/\n|[^\s]+/g) || []
  const key = (word) => norm(word) || word
  const x = a.map(key)
  const y = b.map(key)
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))

  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i][j] =
        x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])

  const ops = []
  let i = 0
  let j = 0

  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && x[i] === y[j]) {
      ops.push({ kind: a[i] === b[j] ? 'same' : 'touch', text: b[j], from: a[i] })
      i += 1
      j += 1
    } else if (i < a.length && (j >= b.length || table[i + 1][j] >= table[i][j + 1])) {
      ops.push({ kind: 'cut', text: a[i] })
      i += 1
    } else {
      ops.push({ kind: 'add', text: b[j] })
      j += 1
    }
  }

  return ops
}

MD.diffNode = (before, after) => {
  const node = h('p.md-out')
  let run = null

  for (const op of MD.diff(before, after)) {
    if (op.text === '\n') {
      if (op.kind !== 'cut') node.append(h('br'))

      run = null
      continue
    }

    const tag = { cut: 'del.md-cut', add: 'ins.md-add', touch: 'span.md-touch', same: 'span' }[
      op.kind
    ]

    if (run && run.kind === op.kind && op.kind !== 'touch') run.el.append(` ${op.text}`)
    else {
      if (node.childNodes.length && node.lastChild.nodeName !== 'BR') node.append(' ')

      run = { kind: op.kind, el: h(tag, op.text) }
      node.append(run.el)
    }
  }

  return node
}

/* ---------- mock dictation ---------- */

const slips = [
  [],
  [
    ['tan stack', 'tanstack'],
    ['analitica', 'analítica'],
    ['pagina', 'página'],
    ['macos', 'mac os'],
    ['reunion', 'reunión'],
    ['manana', 'mañana'],
    ['can not', 'cannot'],
    ['termine', 'terminé'],
    ['typescript', 'type script'],
  ],
  [
    ['eh bueno ', ''],
    ['the the', 'the'],
    ['um ', ''],
    ['vercel', 'Versel'],
    ['yadira', 'Jadira'],
    ['spotify', 'Spotify'],
    ['typescript', 'TypeScript'],
    ['macos', 'macOS'],
    ['gateway', 'gate way'],
    ['analitica', 'analítica'],
  ],
]

// What a speech model hears for a recording. The same model always hears the same.
MD.heard = (recording, model) => {
  const sample = D.promptSamples[recording]
  const set = slips[hash(model || '') % 3]
  let text = sample.raw

  for (const [from, to] of set) text = text.replaceAll(from, to)

  return hash(model || '') % 2 ? `${upperFirst(text)}.` : text
}

MD.recordingSeconds = (recording) =>
  Number((count(D.promptSamples[recording].raw) / 2.6 + 0.7).toFixed(1))

MD.transcribe = (recording, id) => {
  const model = MD.resolve(id)
  const key = MD.keyOf('stt')
  const seconds = MD.recordingSeconds(recording)

  if (!key) return { error: 'Add a key for Speech to text first.' }
  if (!model) return { error: 'Choose a speech model first.' }
  if (store.get('mdState') === 'error') return { error: `${MD.providerLine(key)} did not answer.` }
  if (key.provider !== 'gateway' && /^(localhost|127\.)/.test(MD.host(key)))
    return { error: `Could not reach ${MD.host(key)}.` }
  if (key.provider === 'gateway' && !real(id))
    return { error: `Vercel AI Gateway has no model named ${id}.` }

  const ms = roundMs((MD.yours(id)?.ms || 420 + (hash(id) % 700)) * 0.75 + seconds * 34)

  return {
    text: MD.heard(recording, id),
    seconds,
    ms,
    cost: model.pricePerMinute === null ? null : (seconds / 60) * model.pricePerMinute,
  }
}

/* ---------- prototype bar: states ---------- */

MD.stateSwitch = (life) => {
  const row = document.querySelector('.pb .pb-row')

  if (!row) return

  const states = { ready: 'ready', nokey: 'no key', loading: 'loading', error: 'error' }

  const group = h(
    'div.pb-group',
    { role: 'group', 'aria-label': 'Models state' },
    h('span', 'state'),
    Object.entries(states).map(([value, label]) =>
      h(
        'button',
        { type: 'button', 'data-state': value, onclick: () => store.set('mdState', value) },
        label,
      ),
    ),
  )

  const paint = () => {
    for (const button of group.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.dataset.state === store.get('mdState')))
  }

  row.insertBefore(group, row.querySelector('.pb-end'))
  paint()
  life.on('mdState', paint)
  life.add(() => group.remove())
}

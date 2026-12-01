// Reads pairs of raw and clean text: what each word was heard as, and which words to suggest.
const D = UI2.dictionary

const strip = (token) => token.replaceAll(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
const norm = (token) => D.plain(strip(token)).replaceAll(/[^a-z0-9ñ]/g, '')
const split = (text) => text.split(/\s+/).filter(Boolean)

// For each clean token, the raw token with the same letters, or -1. Longest common subsequence.
function align(raw, clean) {
  const a = raw.map(norm)
  const b = clean.map(norm)
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))

  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1)
      table[i][j] =
        a[i] && a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])

  const map = b.map(() => -1)

  for (let i = 0, j = 0; i < a.length && j < b.length;)
    if (a[i] && a[i] === b[j]) map[j++] = i++
    else if (table[i + 1][j] >= table[i][j + 1]) i += 1
    else j += 1

  return map
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)

  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]

    for (let j = 1; j <= b.length; j += 1)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))

    row = next
  }

  return row[b.length]
}

let cache = null

function load() {
  if (cache) return cache

  const list = D.dictations().map((item) => {
    const raw = split(item.raw)
    const clean = split(item.clean)

    return { ...item, rawTokens: raw, cleanTokens: clean, map: align(raw, clean) }
  })

  const byToken = new Map()

  list.forEach((item) => {
    item.cleanTokens.forEach((token, at) => {
      const key = strip(token)

      if (!byToken.has(key)) byToken.set(key, [])

      byToken.get(key).push({ item, at })
    })
  })

  return (cache = { list, byToken })
}

// The raw tokens [from, to) that became clean tokens [at, at + length).
function heardSpan(item, at, length) {
  const { map, rawTokens, cleanTokens } = item
  const inside = map.slice(at, at + length)

  if (inside.every((index) => index >= 0)) return [inside[0], inside.at(-1) + 1]

  let from = 0

  for (let i = at - 1; i >= 0; i -= 1)
    if (map[i] >= 0) {
      from = map[i] + 1
      break
    }

  let to = rawTokens.length

  for (let i = at + length; i < map.length; i += 1)
    if (map[i] >= 0) {
      to = map[i]
      break
    }

  const want = cleanTokens
    .slice(at, at + length)
    .map(norm)
    .join('')

  let best = null

  for (let i = from; i < to; i += 1)
    for (let j = i + 1; j <= Math.min(to, i + 6); j += 1) {
      const score = distance(rawTokens.slice(i, j).map(norm).join(''), want)

      if (!best || score < best.score) best = { score, span: [i, j] }
    }

  return best && best.score <= Math.max(3, want.length * 0.7) ? best.span : null
}

// A long dictation is cut to the words around the match.
const before = (tokens, at) =>
  `${at > 16 ? '… ' : ''}${tokens.slice(Math.max(0, at - 14), at).join(' ')}`

const after = (tokens, at) =>
  `${tokens.slice(at, at + 16).join(' ')}${tokens.length > at + 18 ? ' …' : ''}`

const evidence = new Map()

// { count, heard: [{ text, count }], examples: [{ day, app, raw: [before, heard, after], clean: [...] , times }] }
function look(word) {
  if (evidence.has(word)) return evidence.get(word)

  const parts = split(word)
  const { byToken } = load()
  const heard = new Map()
  const examples = new Map()
  let count = 0

  for (const { item, at } of byToken.get(strip(parts[0])) || []) {
    if (!parts.every((part, i) => strip(item.cleanTokens[at + i] || '') === strip(part))) continue

    const span = heardSpan(item, at, parts.length)

    if (!span) continue

    const said = item.rawTokens.slice(...span).join(' ')

    if (said === word) continue

    count += 1
    heard.set(said, (heard.get(said) || 0) + 1)

    if (examples.has(item.clean)) examples.get(item.clean).times += 1
    else {
      const text = item.cleanTokens.slice(at, at + parts.length).join(' ')
      const core = text.indexOf(word)

      examples.set(item.clean, {
        day: item.day,
        app: item.app,
        times: 1,
        raw: [before(item.rawTokens, span[0]), said, after(item.rawTokens, span[1])],
        clean: [
          `${before(item.cleanTokens, at)} ${text.slice(0, Math.max(0, core))}`,
          word,
          `${text.slice(Math.max(0, core) + word.length)} ${after(item.cleanTokens, at + parts.length)}`,
        ],
      })
    }
  }

  const result = {
    count,
    last: [...examples.values()][0]?.day,
    heard: [...heard]
      .map(([text, times]) => ({ text, count: times }))
      .sort((a, b) => b.count - a.count),
    examples: [...examples.values()].slice(0, 8),
  }

  evidence.set(word, result)

  return result
}

const common = new Set(
  'I OK PM AM API URL CSS HTML Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December Spanish English'.split(
    ' ',
  ),
)

let pool = null

// Words the cleanup model already spells with capitals inside a sentence, in three dictations or more.
function suggestions() {
  if (!pool) {
    const found = new Map()

    for (const item of load().list) {
      const isName = (at) => {
        const word = strip(item.cleanTokens[at] || '')

        if (common.has(word)) return false
        if (/\p{Ll}\p{Lu}/u.test(word)) return true

        // At the start of a sentence a capital says nothing.
        return (
          /^\p{Lu}\p{Ll}{3,}$/u.test(word) && at > 0 && !/[.?!:,"]$/.test(item.cleanTokens[at - 1])
        )
      }

      for (let at = 0; at < item.cleanTokens.length; at += 1) {
        if (!isName(at)) continue

        // Names in a row are one entry: Apple Developer.
        let end = at + 1

        while (isName(end) && !/[^\p{L}\p{N}]$/u.test(item.cleanTokens[end - 1])) end += 1

        const word = item.cleanTokens.slice(at, end).map(strip).join(' ')

        if (!found.has(word)) found.set(word, new Set())

        found.get(word).add(item)
        at = end - 1
      }
    }

    pool = [...found]
      .map(([word, items]) => ({ word, count: items.size }))
      .filter((item) => item.count >= 2)
      .sort((a, b) => b.count - a.count)
  }

  const taken = D.words().flatMap((word) => [D.fold(word), ...split(word).map(D.fold)])

  return pool.filter((item) => !taken.includes(D.fold(item.word)))
}

Object.assign(D, { look, suggestions })

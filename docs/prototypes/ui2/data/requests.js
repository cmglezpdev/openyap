/* Deterministic mock usage records (shape of UsageEntry in src/shared/usage.ts), seeded, no Math.random.
 * UI2.data.requests: ~700 rows over 365 days up to 2026-12-01, newest first.
 * UI2.data.emptyish: the real situation today, 64 rows over the last 3 days.
 * UI2.data.makeRequests(seed, days, targetSessions): build another set.
 * Only successful provider calls are recorded in the real app, so there is no status or error field. */
window.UI2 = window.UI2 || {}

UI2.data = UI2.data || {}

;(function () {
  var NOW = Date.UTC(2026, 11, 1, 17, 30) // 2026-12-01 17:30 UTC; "today" is 2026-12-01
  var DAY = 86400000

  function rng(seed) {
    var a = seed >>> 0

    return function () {
      a += 0x6d2b79f5

      var t = a

      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)

      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  // [raw as a speech model returns it, cleaned by the cleanup model, language]. Raw has no capitals and few commas.
  var T = [
    [
      'hola buenos dias necesito que me ayudes a revisar el documento de requisitos antes de la reunion',
      'Hola, buenos días. Necesito que me ayudes a revisar el documento de requisitos antes de la reunión.',
      'es',
    ],
    [
      'voy a mover la tarjeta de linear a en progreso y le pongo la etiqueta de bug',
      'Voy a mover la tarjeta de Linear a "En progreso" y le pongo la etiqueta de bug.',
      'es',
    ],
    [
      'gracias por la respuesta lo reviso esta tarde y te cuento',
      'Gracias por la respuesta. Lo reviso esta tarde y te cuento.',
      'es',
    ],
    [
      'el build en vercel falla porque falta una variable de entorno en produccion',
      'El build en Vercel falla porque falta una variable de entorno en producción.',
      'es',
    ],
    [
      'recordatorio comprar pan leche y revisar el correo del banco antes de las seis',
      'Recordatorio: comprar pan, leche y revisar el correo del banco antes de las 6.',
      'es',
    ],
    [
      'creo que deberiamos separar la tabla de solicitudes en su propio componente y paginarla en el cliente',
      'Creo que deberíamos separar la tabla de solicitudes en su propio componente y paginarla en el cliente.',
      'es',
    ],
    [
      'mañana no puedo ir a la reunion tengo cita con el medico pero te paso mis notas',
      'Mañana no puedo ir a la reunión, tengo cita con el médico, pero te paso mis notas.',
      'es',
    ],
    [
      'por favor sube la version nueva a testflight y avisa en el canal cuando este lista',
      'Por favor, sube la versión nueva a TestFlight y avisa en el canal cuando esté lista.',
      'es',
    ],
    [
      'el cliente quiere un presupuesto para la segunda fase incluyendo el modulo de reportes',
      'El cliente quiere un presupuesto para la segunda fase, incluyendo el módulo de reportes.',
      'es',
    ],
    [
      'hoy trabaje en el diccionario y arregle el bug de las entradas duplicadas',
      'Hoy trabajé en el diccionario y arreglé el bug de las entradas duplicadas.',
      'es',
    ],
    [
      'feliz cumpleaños yadira que lo pases genial con toda la familia',
      '¡Feliz cumpleaños, Yadira! Que lo pases genial con toda la familia.',
      'es',
    ],
    [
      'can you take a look at the pull request when you get a chance i changed the retry logic',
      'Can you take a look at the pull request when you get a chance? I changed the retry logic.',
      'en',
    ],
    [
      'um so the problem is that the cleanup model sometimes answers the text instead of cleaning it',
      'The problem is that the cleanup model sometimes answers the text instead of cleaning it.',
      'en',
    ],
    [
      'lets schedule a call for thursday afternoon i can do three or four pm',
      "Let's schedule a call for Thursday afternoon. I can do 3 or 4 PM.",
      'en',
    ],
    [
      'add a test for the key binding and make sure the gateway key can not be used with another base url',
      'Add a test for the key binding and make sure the gateway key cannot be used with another base URL.',
      'en',
    ],
    [
      'thanks for sending that over ill go through it tonight and send my comments tomorrow morning',
      "Thanks for sending that over. I'll go through it tonight and send my comments tomorrow morning.",
      'en',
    ],
    [
      'the new analytics page needs a date range picker with two calendars and a few presets',
      'The new analytics page needs a date range picker with two calendars and a few presets.',
      'en',
    ],
    [
      'reminder to self renew the apple developer account before the end of the month',
      'Reminder to self: renew the Apple Developer account before the end of the month.',
      'en',
    ],
    [
      'i think we should ship the dictionary change first and leave the prompt test for the next release',
      'I think we should ship the dictionary change first and leave the prompt test for the next release.',
      'en',
    ],
    [
      'hey just checking in did the deploy go out yesterday i do not see the new copy on the site',
      "Hey, just checking in. Did the deploy go out yesterday? I don't see the new copy on the site.",
      'en',
    ],
    [
      'necesito que revises el pull request del dashboard porque el build falla con un error de typescript',
      'Necesito que revises el pull request del dashboard, porque el build falla con un error de TypeScript.',
      'es',
    ],
    [
      'esta mañana probe el nuevo modelo de transcripcion y es mucho mas rapido que el anterior',
      'Esta mañana probé el nuevo modelo de transcripción y es mucho más rápido que el anterior.',
      'es',
    ],
    [
      'the pill disappears when i switch spaces on macos can you reproduce it on your machine',
      'The pill disappears when I switch spaces on macOS. Can you reproduce it on your machine?',
      'en',
    ],
    [
      'dime si te sirve el viernes a las diez para revisar la propuesta con el equipo de diseño',
      'Dime si te sirve el viernes a las 10 para revisar la propuesta con el equipo de diseño.',
      'es',
    ],
    [
      'summary of the meeting we agreed on three things first fix the cost column second add filters third write the docs',
      'Summary of the meeting: we agreed on three things. First, fix the cost column. Second, add filters. Third, write the docs.',
      'en',
    ],
    ['ok', 'OK.', 'en'],
    ['si perfecto', 'Sí, perfecto.', 'es'],
    ['sounds good thanks', 'Sounds good, thanks.', 'en'],
    ['dame un minuto y te llamo', 'Dame un minuto y te llamo.', 'es'],
  ]

  var BUNDLES = [
    ['com.todesktop.230313mzl4w4u92', 'Cursor', 0.3, true],
    ['com.tinyspeck.slackmacgap', 'Slack', 0.22, false],
    ['com.google.Chrome', 'Google Chrome', 0.13, false],
    ['com.mitchellh.ghostty', 'Ghostty', 0.1, true],
    ['com.linear', 'Linear', 0.07, false],
    ['notion.id', 'Notion', 0.05, false],
    ['com.apple.mail', 'Mail', 0.05, false],
    ['com.apple.Notes', 'Notes', 0.05, false],
    ['com.apple.MobileSMS', 'Messages', 0.03, false],
  ]

  var PROJECTS = [
    ['openyap', 0.55],
    ['nativo-api', 0.27],
    ['landing-v2', 0.12],
    ['dotfiles', 0.06],
  ]

  // Hour weights, local time (0 to 23): morning and afternoon peaks, a small evening bump.
  var HOURS = [
    0.1, 0, 0, 0, 0, 0.1, 0.4, 1.2, 3, 5, 6, 5.5, 3, 3.2, 5, 5.5, 5, 4, 2.5, 1.2, 1.5, 2, 1.2, 0.5,
  ]

  var PRICE = {
    // USD per audio minute or per million tokens, copied from models.js
    'openai/gpt-4o-mini-transcribe': { in: 1.25, out: 5, token: true },
    'mistral/voxtral-mini-transcribe-3': { perMin: 0.00350004 },
    'elevenlabs/scribe-v2': { perMin: 0.00366672 },
    'microsoft/mai-transcribe-2': { perMin: 0.0016668 },
    'openai/gpt-5.4-nano': { in: 0.2, out: 1.25 },
    'anthropic/claude-haiku-5.5': { in: 0.1, out: 0.5 },
    'google/gemini-3.5-flash-lite': { in: 0.3, out: 2.5 },
  }

  var SPEED = {
    'openai/gpt-4o-mini-transcribe': 1.2,
    'mistral/voxtral-mini-transcribe-3': 0.8,
    'elevenlabs/scribe-v2': 1.1,
    'microsoft/mai-transcribe-2': 0.9,
    'whisper-large-v3-turbo': 0.35,
  }

  function pick(r, list, wi) {
    // weighted pick; weight at index wi (or last)
    var total = 0,
      i

    for (i = 0; i < list.length; i++) total += list[i][wi == null ? list[i].length - 1 : wi]
    var x = r() * total

    for (i = 0; i < list.length; i++) {
      x -= list[i][wi == null ? list[i].length - 1 : wi]
      if (x <= 0) return list[i]
    }

    return list[list.length - 1]
  }

  function words(s) {
    return s.split(/\s+/).filter(Boolean).length
  }

  function round(n, d) {
    var p = Math.pow(10, d)

    return Math.round(n * p) / p
  }

  function uuid(r) {
    var h = '0123456789abcdef',
      s = ''

    for (var i = 0; i < 36; i++)
      s += i === 8 || i === 13 || i === 18 || i === 23 ? '-' : h[Math.floor(r() * 16)]

    return s
  }

  function lognormal(r, median, sigma) {
    var u = Math.max(r(), 1e-9),
      v = r()

    return median * Math.exp(sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v))
  }

  // Which models were configured on a given day (days ago). Mirrors a user who changed models a few times.
  function config(daysAgo, r) {
    if (daysAgo <= 26 && daysAgo >= 14 && r() < 0.55)
      // a short test of a local OpenAI-compatible server: no cost reported
      return {
        provider: 'openai-compatible',
        stt: 'whisper-large-v3-turbo',
        clean: r() < 0.5 ? null : 'llama-3.3-70b-versatile',
        free: true,
      }
    if (daysAgo > 240)
      return {
        provider: 'gateway',
        stt: 'openai/gpt-4o-mini-transcribe',
        clean: daysAgo > 300 ? null : 'openai/gpt-5.4-nano',
      }
    if (daysAgo > 110)
      return {
        provider: 'gateway',
        stt: 'openai/gpt-4o-mini-transcribe',
        clean: 'openai/gpt-5.4-nano',
      }
    if (daysAgo > 40)
      return {
        provider: 'gateway',
        stt: 'mistral/voxtral-mini-transcribe-3',
        clean: 'anthropic/claude-haiku-5.5',
      }
    if (daysAgo > 8)
      return {
        provider: 'gateway',
        stt: 'elevenlabs/scribe-v2',
        clean: 'anthropic/claude-haiku-5.5',
      }

    return {
      provider: 'gateway',
      stt: 'microsoft/mai-transcribe-2',
      clean: 'anthropic/claude-haiku-5.5',
    }
  }

  function make(seed, spanDays, targetSessions, opts) {
    opts = opts || {}

    var r = rng(seed)

    var days = [],
      d,
      total = 0

    for (d = spanDays - 1; d >= 0; d--) {
      var date = new Date(NOW - d * DAY),
        dow = date.getUTCDay() // 0 Sunday

      var weekend = dow === 0 || dow === 6
      var recency = Math.pow(1 - d / Math.max(spanDays, 1), 1.6)
      var p = opts.allActive ? 1 : (weekend ? 0.3 : 0.82) * (0.2 + 0.8 * recency)

      var gap =
        !opts.allActive &&
        ((d >= 139 && d <= 150) ||
          (d >= 251 && d <= 262) ||
          (d >= 70 && d <= 73) ||
          (d >= 330 && d <= 346)) // holidays, sick days, before first use

      var streak =
        !opts.allActive && ((d >= 0 && d <= 11) || (d >= 44 && d <= 58) || (d >= 90 && d <= 96)) // forced runs

      var active = !gap && (streak || r() < p)

      var n = active
        ? Math.max(1, Math.round(lognormal(r, 0.6 + 4.4 * recency + (weekend ? -0.3 : 0.4), 0.55)))
        : 0

      if (opts.allActive) n = Math.max(1, Math.round(lognormal(r, 9, 0.5)))

      days.push({ d: d, n: n })
      total += n
    }

    var scale = targetSessions / total // normalise the density to hit the target
    var rows = []

    days.forEach(function (day) {
      var x = day.n * scale,
        n = Math.floor(x) + (r() < x - Math.floor(x) ? 1 : 0)

      if (day.n > 0 && n === 0) n = r() < 0.7 ? 1 : 0
      if (!n) return

      var cfg = config(day.d, r)
      var base = NOW - day.d * DAY

      var dayStart = Date.UTC(
        new Date(base).getUTCFullYear(),
        new Date(base).getUTCMonth(),
        new Date(base).getUTCDate(),
      )

      var times = []

      for (var i = 0; i < n; i++) {
        var h = pick(
          r,
          HOURS.map(function (w, hi) {
            return [hi, w]
          }),
        )[0]

        var t = dayStart + h * 3600000 + Math.floor(r() * 3600000)

        if (day.d === 0 && t > NOW) t = NOW - Math.floor(r() * 3 * 3600000)

        times.push(t)
      }

      times.sort(function (a, b) {
        return a - b
      })

      times.forEach(function (t) {
        rows.push(session(r, t, cfg))
      })
    })

    var flat = []

    rows.forEach(function (s) {
      s.forEach(function (x) {
        flat.push(x)
      })
    })

    flat.sort(function (a, b) {
      return a.createdAt < b.createdAt ? -1 : 1
    })

    flat.forEach(function (x, i) {
      x.id = i + 1
    })

    return flat.reverse()
  }

  function session(r, t, cfg) {
    var parts = 1 + (r() < 0.35 ? 1 : 0) + (r() < 0.12 ? 1 : 0)

    var raw = [],
      clean = [],
      lang = null,
      k

    var tpl = T[Math.floor(r() * T.length)]

    for (k = 0; k < parts; k++) {
      var x = k === 0 ? tpl : T[Math.floor(r() * T.length)]

      if (lang && x[2] !== lang && k > 0) x = tpl

      lang = lang || x[2]
      raw.push(x[0])
      clean.push(x[1])
    }

    var rawText = raw.join(' '),
      cleanText = clean.join(' ')

    var w = words(rawText)
    var audio = round(Math.max(1.1, w / (2.1 + r() * 0.9) + 0.6 + r() * 1.2), 2)
    var sid = uuid(r)

    var target =
      r() < 0.04
        ? null
        : (function () {
            var b = pick(r, BUNDLES, 2)

            return {
              bundleId: b[0],
              appName: b[1],
              project: b[3] && r() < 0.9 ? pick(r, PROJECTS, 1)[0] : null,
            }
          })()

    var speed = SPEED[cfg.stt] || 1
    var sttMs = Math.round((380 + audio * 38) * speed * lognormal(r, 1, 0.22))

    var stt = {
      id: 0,
      sessionId: sid,
      kind: 'transcription',
      createdAt: new Date(t).toISOString(),
      provider: cfg.provider,
      model: cfg.stt,
      text: rawText,
      elapsedMs: sttMs,
      audioSeconds: audio,
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      words: w,
      target: target,
    }

    var p = PRICE[cfg.stt]

    if (cfg.free) stt.costUsd = null
    else if (p && p.token) {
      stt.inputTokens = Math.round(audio * 10)
      stt.outputTokens = Math.round(w * 1.5)
      stt.costUsd = round((stt.inputTokens * p.in + stt.outputTokens * p.out) / 1e6, 8)
    } else if (p) stt.costUsd = round((audio / 60) * p.perMin, 8)

    var out = [stt]

    if (cfg.clean) {
      var cw = words(cleanText),
        cp = PRICE[cfg.clean]

      var inTok = 118 + Math.round(w * 1.55),
        outTok = Math.round(cw * 1.45)

      var cms = Math.round(
        (300 + outTok * (cfg.clean.indexOf('haiku') > -1 ? 4.5 : 6.5)) * lognormal(r, 1, 0.25),
      )

      var at = t + sttMs + 40 + Math.floor(r() * 60)

      out.push({
        id: 0,
        sessionId: sid,
        kind: 'cleanup',
        createdAt: new Date(at).toISOString(),
        provider: cfg.provider,
        model: cfg.clean,
        text: cleanText,
        elapsedMs: cms,
        audioSeconds: null,
        inputTokens: inTok,
        outputTokens: outTok,
        costUsd: cfg.free || !cp ? null : round((inTok * cp.in + outTok * cp.out) / 1e6, 8),
        words: cw,
        target: target,
      })
    }

    // A cleanup can fail and the raw text gets pasted; only the transcription is recorded then.
    return out
  }

  UI2.data.makeRequests = make
  UI2.data.requests = make(20261201, 365, 364)
  UI2.data.emptyish = make(779, 3, 32, { allActive: true })
})()

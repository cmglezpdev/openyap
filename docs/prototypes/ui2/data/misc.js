/* Mock data for the ui2 prototype. Shapes follow the real app (src/shared/*.ts). Fields marked "new" in FACTS.md do not exist in the app today. */
window.UI2 = window.UI2 || {}

UI2.data = UI2.data || {}

;(function () {
  var D = UI2.data

  D.today = '2026-12-01'

  /** settings.dictionary is a plain string[]: trimmed, 1 to 100 chars, unique, at most 1000. No metadata exists. */
  D.dictionary = [
    'OpenYap',
    'Nativo',
    'Vercel',
    'TanStack',
    'shadcn/ui',
    'Tailwind',
    'Supabase',
    'Postgres',
    'Kubernetes',
    'pnpm',
    'Playwright',
    'Electron',
    'Zod',
    'Linear',
    'Notion',
    'macOS',
    'Whisper',
    'Gemini',
    'Claude Code',
    'Yadira Lezama',
    'Güines',
    'Camagüey',
    'Cmglezpdev',
    'ElevenLabs',
    'GraphQL',
  ]

  /** Exact value of defaultCleanupPrompt in src/shared/settings.ts. */
  D.defaultPrompt =
    'Clean up this dictated text. Fix punctuation, capitalization, and obvious transcription mistakes. Preserve the meaning and language. Return only the cleaned text.'

  /** Raw is what a speech model returns for sloppy speech; clean is a plausible result of the default prompt plus the dictionary above. */
  D.promptSamples = [
    {
      id: 'es-standup',
      lang: 'es',
      label: 'Standup en español',
      raw: 'eh bueno ayer termine lo de la pagina de analitica y hoy voy a empezar con el diccionario pero no se si usar tan stack table o hacerlo a mano',
      clean:
        'Ayer terminé lo de la página de analítica y hoy voy a empezar con el diccionario, pero no sé si usar TanStack Table o hacerlo a mano.',
    },
    {
      id: 'en-bug',
      lang: 'en',
      label: 'Bug report in English',
      raw: 'so the the pill gets stuck after i hold the right option key for like two seconds and then let go um it only happens on macos when spotify is playing',
      clean:
        'The pill gets stuck after I hold the Right Option key for about two seconds and then let go. It only happens on macOS when Spotify is playing.',
    },
    {
      id: 'es-mensaje',
      lang: 'es',
      label: 'Mensaje a un cliente',
      raw: 'hola yadira te escribo para confirmar la reunion del jueves a las tres de la tarde si no te va bien dime y la movemos al viernes por la manana',
      clean:
        'Hola Yadira, te escribo para confirmar la reunión del jueves a las 3 de la tarde. Si no te va bien, dime y la movemos al viernes por la mañana.',
    },
    {
      id: 'en-commit',
      lang: 'en',
      label: 'Commit message',
      raw: 'fix the key binding so a key added for vercel gateway can not be used against another base url and add a test for it',
      clean:
        'Fix the key binding so a key added for Vercel Gateway cannot be used against another base URL, and add a test for it.',
    },
    {
      id: 'mix-spanglish',
      lang: 'mix',
      label: 'Spanglish',
      raw: 'necesito que revises el pull request del dashboard porque el build en vercel falla con un error de typescript en el componente de la tabla',
      clean:
        'Necesito que revises el pull request del dashboard, porque el build en Vercel falla con un error de TypeScript en el componente de la tabla.',
    },
  ]

  /** apps: what listDictatedApps returns, plus count. */
  D.apps = [
    { bundleId: 'com.todesktop.230313mzl4w4u92', appName: 'Cursor', count: 212 },
    { bundleId: 'com.tinyspeck.slackmacgap', appName: 'Slack', count: 148 },
    { bundleId: 'com.google.Chrome', appName: 'Google Chrome', count: 96 },
    { bundleId: 'com.mitchellh.ghostty', appName: 'Ghostty', count: 71 },
    { bundleId: 'com.linear', appName: 'Linear', count: 44 },
    { bundleId: 'notion.id', appName: 'Notion', count: 38 },
    { bundleId: 'com.apple.mail', appName: 'Mail', count: 27 },
    { bundleId: 'com.apple.Notes', appName: 'Notes', count: 22 },
    { bundleId: 'com.apple.MobileSMS', appName: 'Messages', count: 14 },
  ]

  D.projects = [
    { project: 'openyap', count: 168 },
    { project: 'nativo-api', count: 74 },
    { project: 'landing-v2', count: 31 },
    { project: 'dotfiles', count: 12 },
  ]

  /** Keys today: { ref, lastFour, binding } only. name, baseUrl (as a field), createdAt and lastUsed are new. */
  D.keys = [
    {
      ref: '6f1c2f1e-8a3b-4b6e-9d51-0c7a1e5b2a10',
      name: 'Personal gateway',
      provider: 'gateway',
      baseUrl: null,
      lastFour: '4f9a',
      createdAt: '2026-03-02T10:14:00.000Z',
      lastUsed: '2026-12-01T08:41:00.000Z',
    },
    {
      ref: '0b9e4d7c-52f1-4a0c-8e63-7d2b9c1f3e44',
      name: 'Nativo team gateway',
      provider: 'gateway',
      baseUrl: null,
      lastFour: 'c20d',
      createdAt: '2026-08-19T16:02:00.000Z',
      lastUsed: '2026-11-26T17:20:00.000Z',
    },
    {
      ref: 'a3d8e2b1-7c04-4e9f-b1a6-5f0d8c2e7b93',
      name: 'Groq speed tests',
      provider: 'openai-compatible',
      baseUrl: 'https://api.groq.com/openai/v1',
      lastFour: '7Qe1',
      createdAt: '2026-10-05T09:30:00.000Z',
      lastUsed: '2026-11-12T12:05:00.000Z',
    },
    {
      ref: 'e5c71a90-3b2d-4f68-a4c7-1d9e6b0a8f25',
      name: 'LM Studio on this Mac',
      provider: 'openai-compatible',
      baseUrl: 'http://localhost:1234/v1',
      lastFour: 'lm-1',
      createdAt: '2026-11-03T20:11:00.000Z',
      lastUsed: null,
    },
  ]

  D.providers = [
    { id: 'gateway', name: 'Vercel AI Gateway', logo: 'vercel', baseUrl: null },
    {
      id: 'openai-compatible',
      name: 'OpenAI-compatible',
      logo: 'generic',
      baseUrl: 'required, https:// (http:// only for localhost)',
    },
  ]

  /** Real names of recordingSound (src/shared/sounds.ts). Default is felt. A start and a stop wav exists for each except off. */
  D.sounds = [
    { id: 'felt', name: 'Felt' },
    { id: 'felt-duo', name: 'Felt duo' },
    { id: 'thock', name: 'Thock' },
    { id: 'pop', name: 'Pop' },
    { id: 'tick', name: 'Tick' },
    { id: 'chime', name: 'Chime' },
    { id: 'off', name: 'Off' },
  ]

  D.defaultSound = 'felt'
  D.pauseMedia = true

  /** Real defaults (src/shared/hotkeys.ts). keyCode 2 is D, 61 is Right Option. */
  D.hotkeys = {
    toggle: {
      kind: 'chord',
      keyCode: 2,
      modifiers: ['option'],
      label: 'Option + D',
      hint: 'Press once to start recording and again to stop.',
    },
    hold: {
      kind: 'modifier',
      keyCode: 61,
      label: 'Right Option',
      hint: 'Record while you hold it. A tap shorter than 200 ms is ignored.',
    },
  }

  D.themes = [
    { id: 'gradient', name: 'Gradient', default: true },
    { id: 'graphite', name: 'Graphite' },
    { id: 'noise', name: 'Noise' },
  ]

  /** Project rules: pattern has {project} exactly once; * matches any text. Matched against the window title of the app with that bundle ID. */
  D.projectRules = [
    { bundleId: 'com.todesktop.230313mzl4w4u92', pattern: '* — {project} — Cursor' },
    { bundleId: 'com.mitchellh.ghostty', pattern: '{project} — *' },
    { bundleId: 'com.google.Chrome', pattern: '* - {project} · Pull request - Google Chrome' },
  ]
})()

# Landing page prototype brief

Throwaway HTML prototypes of the OpenYap website. The user opens `index.html`, switches between variants A, B and C, and picks one. The winner is rebuilt later in Astro. No app code changes in this round. Product copy is English.

## What the user asked for

- A landing page for OpenYap 0.1.0, the first public release. Free, open source (MIT), macOS on Apple Silicon.
- It must look and move like the app: black and white, calm, the same tokens, fonts, easings, icons and the same care with transitions. It is the app's website, so a visitor who later opens the app recognizes it.
- Not a generic AI landing page. No floating blob above a headline, no row of four icon cards with three lines each, no gradient orbs, no "trusted by" logo wall, no testimonials.
- Features are explained by showing, not telling. Each feature is a short film made by hand in HTML, CSS and JS: a fake cursor moves, text gets typed, buttons press, panels open. It plays by itself like a video. The visitor watches, they do not have to click anything. Short captions carry the words.
- The hero is a film of using the app, roughly: a Mac desktop, a terminal opens, Claude Code runs in it, the user dictates (the pill records, then transcribes), the cleaned text is pasted into the prompt, then the user goes to the menu bar tray icon, opens the OpenYap window, closes it, reopens it from the tray. Adapt the order so it reads well, keep it to about 20 to 40 seconds, and loop it.
- Analytics is the feature the user loves most. Show it in depth: the page opens and the bars grow in, the cursor hovers bars and the tooltip appears, the range filter changes (7 days, 30 days, all), the metric strip counts up, the page scrolls to the models panel and the requests table. Use the operator's real numbers from `data/stats.js` (`window.OPENYAP_STATS`, about 2,900 dictations, 621,000 words, $8.25 total cost, 128 words per minute, daily rows from Jul 24 to Dec 3 2026).
- Dictionary film: the cursor opens Dictionary, types a word (for example `Supabase` or `Kubernetes`), saves it, then a dictation plays where the transcript says "super base" and the cleanup strikes it through and replaces it with `Supabase`.
- Other features to cover, briefer: the pill and its states (recording bars, transcribing shimmer, pasting, error), cleanup (filler words and punctuation fixed, raw versus clean), history (every dictation kept, a failed one recovered and copied), bring your own key (Vercel AI Gateway or any OpenAI-compatible server, choose the speech model and the cleanup model, you pay the provider directly, cents per day), project rules (window title becomes the project), hotkeys (⌥D toggles, hold right Option), pill position (Left, Center, Right) and hide when idle, in-app updates.
- A clear way to get it: the install command with a copy button, a download link to the latest GitHub release, the GitHub repo, the requirements (macOS, Apple Silicon), and a one-line note that it is self-signed so the curl install avoids the Gatekeeper warning.

## Facts from the code

Read these before you design. The code is the truth, the screenshots may be older.

- Tokens, themes, easings, radii, fonts: `src/renderer/app/globals.css` (copy the exact `:root` and theme tokens and the easings `--out`, `--spring-soft`, `--spring`). The app font is the system stack, `-apple-system, BlinkMacSystemFont`. A website may add one display face for headlines if it earns its place, but body and every app mock use the system stack.
- Components: `src/renderer/app/components/ui/*.tsx` (button, badge, chip, kbd, metric, chart, bar-list, sidebar, table, tabs, word-tag, tooltip). Your mocks of the app window must look like these.
- The window shell and sidebar: `src/renderer/app/Shell.tsx`, `components/ui/sidebar.tsx`. Pages: History, Analytics, Dictionary, Speech to text, Cleanup, API keys, Settings.
- Analytics: `src/renderer/app/analytics/AnalyticsPage.tsx` and `analytics/components/` (MetricStrip, TimelineChart, ActivityCalendar, ModelsPanel, RequestsTable, RangePicker, FilterChips, Sparkline). Copy how the bars animate in and how the tooltip looks.
- Dictionary: `src/renderer/app/dictionary/`. History: `src/renderer/app/history/`.
- The pill: `src/renderer/pill/pill.css`, `PillView.tsx`, and the animation study `docs/prototypes/p10-pill-animations.html`. Reuse its real states and motion.
- Icons: app icon `resources/icon.svg`, tray icon `resources/tray.svg`. The app uses lucide icons, draw them as inline SVG.
- Earlier prototypes in the same look: `docs/prototypes/ui1-shell.html`, `docs/prototypes/ui2-app.html`, `docs/prototypes/onboarding/*.html`.
- Screenshots of the real app: `docs/evidence/p9-analytics*.png`, `docs/evidence/p10-*.png`, `docs/evidence/onboarding/`. Look at a few with the Read tool.
- Install command: `curl -fsSL https://raw.githubusercontent.com/cmglezpdev/openyap/main/install.sh | sh`. Repo: `https://github.com/cmglezpdev/openyap`. Releases: `https://github.com/cmglezpdev/openyap/releases/latest`. Details in `README.md` and `docs/release.md`.

## Look and motion

- Near-black and grays, white type, accent used sparingly. Every colour is a CSS custom property. Support the app's dark look first. A light mode is optional.
- Motion follows the app: soft spring for things that appear, press scales to 0.96, crossfades, shimmer for work in progress. The films may loop. Everything else does not loop. `prefers-reduced-motion` shows each film's final frame, still.
- Films start when they scroll into view (IntersectionObserver) and pause when they leave. Each film runs on a small timeline you can seek, so `#film=<id>&t=<seconds>` (or `?t=`) freezes a film at a moment for screenshots.
- A fake macOS cursor drives the films. Make it smooth (eased paths, a click ripple or a press on the target).

## Rules for your file

- One self-contained file `docs/prototypes/landing/<letter>.html`. It may load `data/stats.js` with a relative `<script src>`. No other network, no CDN, no web fonts from the network. It opens from `file://` and inside an iframe. Inline SVG icons.
- Desktop first at 1440 × 900, still right at 1280 × 800, and readable at 390 px wide with no horizontal scroll (films may scale down).
- Verify it yourself. A screenshot helper is ready: `node <scratch>/pw/shot.mjs <file.html or file:// URL with hash> <out.png> [width] [height] [waitMs] [fullPage 0|1]`, where `<scratch>` is `/private/tmp/claude-501/-Users-cmglezpdev--t3-worktrees-openyap-t3-67a2e17e-30a0b6e05b2bbe9d/d174e206-9b18-477b-b617-d65291313a84/scratchpad`. It prints console errors. Write your own Playwright script next to it if you need to scroll or seek (import `playwright` from `<scratch>/pw/node_modules`, launch with the same `executablePath` as `shot.mjs`). Save screenshots into `<scratch>/shots/<letter>/`: the full page, the hero at three moments, and each film at two moments, plus one at 390 px wide. Look at them with the Read tool and fix what looks wrong. No console errors.
- Do not touch any file outside `docs/prototypes/landing/<letter>.html` and your screenshot folder.

Report: the idea of your variant in two sentences, its trade-offs, the screenshot paths, and anything you could not do.

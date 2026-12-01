# ui2 prototype: Analytics, Dictionary, Models, Prompt, Settings

Throwaway HTML prototype of OpenYap (Electron dictation app, macOS first). The user picks one variant per page and one navigation layout, gives feedback, and the winner is later rebuilt with the React components in `src/renderer/app/components/ui`. No app code changes in this round. Product copy is English.

## Output

One self-contained file, `docs/prototypes/ui2-app.html`, built by `node docs/prototypes/ui2/build.mjs` (inlines every css/js in `ui2/`, no network, opens from `file://`). Never edit the built file.

| Folder in `ui2/` | Owner | Content |
| --- | --- | --- |
| `kit/` | kit agent | tokens, components, window shell, navigation layouts, prototype switcher bar |
| `data/` | data agent | `FACTS.md`, realistic mock data, lab and provider logos |
| `pages/analytics/` | analytics agent | 3 variants |
| `pages/models/` | models agent | speech to text, cleanup with prompt and test bench, API keys; 3 variants |
| `pages/dictionary/` | library agent | 3 variants |
| `pages/settings/` | library agent | appearance, hotkeys, sound, projects; 3 variants |

Edit only your own folder. If the kit lacks something, build it in your folder with a page-prefixed class and list it in your report.

## Contract

Plain scripts, no modules, one global `UI2`.

```js
UI2.definePage('analytics', {
  variants: [{ id: 'A', name: 'Short name', note: 'One sentence: the idea and its trade-off' , mount(el, ctx) { ...; return () => {/* cleanup */} } }],
})
```

Page ids: `history` (static stand-in from kit), `analytics`, `dictionary`, `stt`, `cleanup`, `keys`, `appearance`, `hotkeys`, `sound`, `projects`. The pages `stt`, `cleanup`, `keys` share variant ids A/B/C, and so do the four settings pages, so a letter is one design language. `mount` gets an empty element that already sits inside the scrolling card (page title and description are drawn by the shell unless `ctx.embedded`), must work from 560 px to 1180 px of content width (use container queries), and must clean up listeners. `ctx = { embedded, navigate(pageId), variant }`. State shared across pages (selected models, keys, prompt, dictionary) lives in `UI2.store` (`get`, `set`, `on`), so a key added in `keys` shows in `stt`.

## Style rules

- Same look as the shipped app: start from `src/renderer/app/globals.css` (exact tokens, easings `--out`, `--spring-soft`, `--spring`), `src/renderer/app/components/ui/*.tsx` and `docs/prototypes/ui1-shell.html`, `ui1-history.html` (chosen: shell B, history B cozy). Near-black and grays, 12 to 14 px text, amber `--raw` only for "before cleanup" text. Three themes: gradient (default), graphite, noise. Every colour is a token.
- Motion the user loves: popovers and menus bounce open softly (`popup-open` with `--spring-soft`), press scales 0.96, icons animate when their tab activates, the sliding marker glides, cards lift slightly, page enter blur. Add good micro-motion (numbers count up, bars grow, list rows stagger in under 300 ms, tabs slide and crossfade, height changes animate). Nothing loops unless work runs. `prefers-reduced-motion` turns it all off and stays readable.
- No native select, date input, datalist or multi-select. Custom, keyboard operable, with accessible names. Escape closes, focus returns. Popovers never clip outside the window.
- Use semantic, shadcn-like parts (Button, Tabs, ToggleGroup, Select, Popover, Command, Calendar, Switch, Slider, Badge, Table, Dialog, Tooltip, Kbd, Skeleton, Empty) so each maps to a shadcn component.
- Ship less, ship better. Each control must earn its place. No filler text, no helper sentence under every field, no giant stretched cards, no empty halves.
- The three variants must differ in structure and idea, not in paint. Each must be good enough to ship.
- Lab and provider logos are monochrome inline SVG (`currentColor`) from `data/`. Every model shows logo, name, id, and price.

## What the user asked for (from their message)

- **Prompt / cleanup:** the prompt editor with Reset to default, plus a Test section: write badly written text or dictate something, press Run, and see the result from the configured model and prompt, to iterate on the prompt. Prompt belongs next to the cleanup model.
- **Dictionary:** the current one looks bad. Make it look much better. No suggestions given, so propose.
- **Models:** speech to text and cleanup are separate screens or tabs, never side by side. Models are many, so show a full list on the page rather than a dropdown, filtered to transcription models for speech to text and to text models for cleanup. Each row: lab icon, name, id, price per token (or per minute), and which is selected. Provider has its icon.
- **Keys:** a separate place to create API keys with a name the user types and a provider, stored and later chosen by that name. Today the list only shows `••••1234`.
- **Analytics, the biggest one:** today it has a wall of filters (search, from, to, range, kind, cost availability, models multi-select, advanced filters) that is cramped in a small window. Wanted: cards on top (words, audio, requests, cost), filters collapsed behind one button that opens a popover with every option and active filters visible, no text search (History has it). One date range control: presets (last 7, 30, 90 days, this month, all time) and custom, with two calendars side by side for a range as on flight sites, in one popover. Model picker with logo, name, id. Simple analytics on top, deeper ones below. Other charts organised, hidden, or removed. Activity calendar paints every cell of the year even when empty, with more data around it: words per minute, median latency, current streak and the rest from the old dashboard. At the bottom all requests in a proper TanStack-Table-style table: sort, column show/hide menu, filter, pagination, row detail.
- **Settings:** appearance swatches are too stretched, make them squarer. Hotkeys and recording sound stay in Settings. Model settings leave Settings. Group things.
- **Navigation:** the distribution between sidebar and pages is the main question. Show options.

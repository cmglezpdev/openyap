# Kit

Run from the repo root.

```sh
node docs/prototypes/ui2/build.mjs --only analytics --out /tmp/analytics.html   # your own build. --only takes folder names in pages/, comma list
node docs/prototypes/ui2/build.mjs --only none --demo --out /tmp/kit.html       # component gallery on Analytics. Its source is kit/demo.js
node docs/prototypes/ui2/kit/shoot.mjs /tmp/analytics.html /tmp/shots \
  "nav=1&page=analytics&analytics=B&size=compact" \
  "nav=1&page=analytics&size=default @click=#range @wait=300 @name=range-open"
```

`shoot.mjs` is headless. It fails on a console error, a warning, a network request, a page that scrolls sideways, or a floating part outside the window. Steps after a state run in order: `@click=css @hover=css @press=Key @type=text @scroll=px @wait=ms @name=file`. Options: `--full` (desktop and prototype bar), `--reduced` (reduced motion), `--view 1800x1100`.

Hash: `nav` 1 to 4, `page`, `theme` gradient/graphite/noise, `size` compact/default/large/full or `900x640`, `side=0` hidden sidebar, `bar=0` collapsed bar. Variant letters: `analytics`, `dictionary`, `models` (stt, cleanup, keys), `settings` (appearance, hotkeys, sound, projects).

## Rules for a page

- The build wraps each file in its own strict function, so top-level names stay private. To share between your files, use `UI2.<yourPage> = {}`.
- The shell draws the title and description. **Never draw a page title**, also when `ctx.embedded`: then the shell draws an `h2` section heading above you. When embedded, do not stick to the top and do not fill the height.
- `el` is a size container named `page`. Write `@container page (max-width: 640px) { ... }`. Its width is 560 to 1180 px. Do not use media queries or `100vw`.
- Prefix your classes (`an-`, `md-`, `dc-`, `st-`). Set margin, width and grid at the call site, never the colours of a kit part. Put every colour on a token from `kit.css`.
- Return a cleanup from `mount` for store listeners, observers, timers and `window` listeners. Listeners on your own nodes need none.
- The keys 1 to 4 and A to C belong to the prototype bar, except in inputs, menus and lists. Put `data-capture-keys` on a focused element that records keys (hotkeys).
- Coordinates: nothing is scaled. Popovers live in `.win > .layer`, outside your element, so style their content with a class of yours and not with a descendant selector of the page.

```js
UI2.definePage('analytics', {
  variants: [{ id: 'A', name: 'Overview', note: 'One sentence.', mount(el, ctx) {
    ctx.setActions(UI2.button({ label: 'Export', variant: 'outline' }))  // right of the title, or of the section heading
    el.append(UI2.h('div.card', UI2.h('div.card-content', 'Hello')))
    return UI2.store.on('sttModel, keys', () => {})
  } }],
})
```

`ctx`: `embedded`, `variant` (letter), `navigate(pageId)`, `scroller` (scroll element), `setActions(...nodes)`.

## Core

| Call | Notes |
| --- | --- |
| `h('button.btn.x', { onclick, style, class, dataset, html, 'aria-label' }, ...children)` | Props are optional. Children may be nodes, text, arrays, `false`. |
| `icon('history', { size, strokeWidth, class })` | lucide. 237 names in `kit/icons.js`. For another one, add it to `UI2.icons` in your file: the inner SVG markup. |
| `logo('openai', { size })` | From `data/logos.js`. Accepts lab and provider ids. |
| `store.get(key)`, `store.set(key, value \| fn)`, `store.on('a, b', fn)` | `on` returns a stop function. Never mutate a value. Keys: `theme`, `sttModel`, `cleanupModel` (model ids), `sttKey`, `cleanupKey` (key `ref`), `keys`, `prompt`, `dictionary`, `hotkeys`, `sound`, `pauseMedia`, `projectRules`. A new key reads `UI2.data[key]`. |
| `model(id)`, `key(ref)` | Look up in the data and the store. |
| `fmt.int compact percent usd clock duration date dateYear time` | `fmt.usd` is the app's cost rule. |
| `date.iso parse add addMonths monthStart today range` | Days are `'YYYY-MM-DD'` strings in local time. `date.today()` is the mock today. |

## Motion

`reduced()`, `animate(el, keyframes, options)` (a promise, does nothing with reduced motion), `stagger(nodes)`, `countUp(el, 12840, { format: fmt.int })`, `resize(el, change)` (animates the height), `collapse(el, open)`, `swap(host, node, dir)` (slide and crossfade with height), `flip(list, change)` (children travel, `data-key` keeps identity), `glide(container, () => activeEl)` (sliding highlight: the container needs `position: relative; isolation: isolate`, call the result after a change). Classes: `press`, `popup`, `page-enter`, `crossfade`, `text-shimmer`, `spin`. `--out`, `--spring-soft`, `--spring` are CSS only. In `animate` use `UI2.ease.out` or `UI2.ease.soft`.

## Components

| Part | JS | Class |
| --- | --- | --- |
| Button | `button({ label, icon, iconEnd, variant, size, onClick, tooltip, ariaLabel, disabled, attrs })` | `.btn[data-variant][data-size]`. Variants `default outline outline-destructive secondary ghost destructive link`. Sizes `xs sm lg icon icon-sm icon-xs icon-2xs` |
| Copy | `copyButton(() => text)` | |
| Card | | `.card[data-size=sm][data-variant=raw][data-interactive]` > `.card-header` (`.card-title .card-description .card-action`), `.card-content`, `.card-footer` |
| Item list | | `.items` > `.item[data-interactive]` > `.item-media .item-content(.item-title .item-description) .item-actions` |
| Field | `input({ value, placeholder, label, icon, end, onInput, onEnter, attrs })`: `.input` is the field. `textarea({ value, label, onInput })` grows with its text | `.field .label .field-error .input .input-group .textarea`, `aria-invalid` |
| Switch, checkbox | `switch({ checked, label, onChange })`, `checkbox({ checked: true/false/'mixed', ... })`, read and write `.checked` | |
| Slider | `slider({ min, max, step, value, label, format, onInput, onChange })`, `.set(n)` | |
| Toggle group | `toggleGroup({ items: [{ value, label, icon, tone }], value, onChange, variant, size, label })`, `.set(v)` | `segmented` (default, sizes `sm xs`) or `outline` |
| Tabs | `tabs({ items: [{ value, label, icon, count }], value, onChange(value, dir), look, label })`, `.set(v)`. Pass `dir` to `swap` | look `underline` or `segmented` |
| Select | `select({ options: [{ value, label, icon, logo, hint, description, group, disabled }], value, onChange, label, placeholder, searchable, size, width, popoverWidth, align })`, `.value`, `.set(v)`, `.setOptions(list)` | |
| Command | `command({ items, onSelect(item), multiple, placeholder, empty, render(item), maxHeight })` -> `{ el, input, setItems, focus }`. Items also take `selected`, `keywords`. Put `el` in a popover with `pad: false` or on the page | |
| Popover | `popover(anchor, node or close => node, { side, align, offset, width, matchWidth, pad, class, label, onClose })` -> `{ el, close, update }`. Call it in the anchor's click: a second call closes. `data-autofocus` gets the focus | `.popover-title .popover-description` |
| Menu | `menu(anchor, items or () => items, { align })`. Items `{ label, icon, hint, description, onSelect, variant: 'destructive', disabled, checked, keepOpen }`, `'-'`, `{ heading }`. With `checked` it stays open | |
| Tooltip | `tooltip(el, 'text' or [nodes] or () => value, { side, align, delay })` | |
| Dialog | `dialog({ title, description, body, footer: close => [buttons], size: sm/md/lg/xl, onClose })`, `confirm({ title, description, action, destructive, onConfirm })` | |
| Toast | `toast('Saved', { type: 'success'/'error', icon, action: { label, onClick }, duration })` | |
| Calendar | `rangeCalendar({ from, to, min, max, months, onChange({ from, to }), onPreview })`, `.set({ from, to })`, `.value`, `.selecting()`. Two months, one when the window is under 640 px | |
| Table | Your own rows | `.table-wrap` > `table.table`. `th[aria-sort]` > `button.th-sort` with `icon('arrow-down')`. `.num` aligns right. `tr[data-interactive][data-state=selected]` |
| Small parts | `badge(text, { variant, icon })`, `chip(text, { icon, onRemove })`, `kbd('⌥', 'D')`, `skeleton(w, h)`, `empty({ icon, title, description, actions })` | `.badge` variants `default secondary outline destructive raw`. `.alert[data-variant=destructive] .separator .muted .num .mono .truncate .sr-only` |
| Sticky toolbar | Not when embedded | `.sticky-bar` as the first child of `el`. The shell sets `data-scrolled` |
| Theme swatch | | `.theme-preview[data-theme]` > `span` + `i`. Set `store.set('theme', id)` |

Escape, outside click, Tab trap, focus return, flip and clamp work in every floating part. Nested parts close from the top.

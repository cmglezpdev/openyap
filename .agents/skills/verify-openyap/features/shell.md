# Main window shell

The workspace keeps one content card beside the sidebar. Hiding the sidebar expands the card, and the sidebar peeks over it from the left edge. Appearance offers Gradient, Graphite, and Noise backgrounds.

## Sub-features

- `shell-navigation` preserves named links, hashes, mounted drafts, one page heading, and the sliding marker.
- `shell-pinning` saves the sidebar choice and toggles with Sidebar or Command+B / Control+B.
- `shell-peek` opens at the left edge or when keyboard focus enters navigation, then hides on exit or Escape.
- `shell-themes` saves the chosen theme and restores it on reload before visible paint.
- `shell-chart-hover` dims other bars in the hovered chart and keeps its tooltip.

## How to get to it (user POV)

- Open the app, then use the links of Main navigation: `History`, `Analytics`, and `Dictionary` under Workspace, `Speech to text`, `Cleanup`, and `API keys` under Models, and `Settings` at the bottom (Command+, or Control+, opens it).
- Click Sidebar beside the native window buttons, or press Command+B on macOS and Control+B elsewhere.
- With the sidebar hidden, move to the left edge or Tab from Sidebar into navigation.
- Open Settings, then Appearance, and choose Gradient, Graphite, or Noise.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, `$C doctor`, and `$C configure-models`. Set Recording sound to Off before recording.

- **Groups.** `$C snapshot --role navigation --name Main` lists `Workspace` with History, Analytics, Dictionary, then `Models` with Speech to text, Cleanup, API keys, then Settings alone at the bottom. The configured workspace opens on `History`. `$C press --key Meta+Comma` opens Settings (Control+Comma elsewhere) and only `Settings` has `aria-current=page`.
- **Pin.** `$C click --role button --name Sidebar`; `$C wait --role button --name Sidebar --attr-is aria-expanded=false`; `$C shell`. Card x is 8, width is 1184 at the default 1200 px window. `$C press --key Meta+b` pins it on macOS. The expanded card x is 188, width is 1004.
- **Pointer peek.** Hide it, then `$C hover --testid sidebar-edge`; `$C wait --css '[data-slot="sidebar-wrapper"]' --attr-is data-peek=true`; `$C shell`; `$C screenshot --path shell/peek.png`. Hover the Graphite radio in Appearance to leave it, then wait for data-peek=false. The header is a drag region, so move the pointer to content, not the heading.
- **Keyboard peek.** Pin it, then click Sidebar to hide it and `$C wait --role button --name Sidebar --attr-is aria-expanded=false`. Run `$C press --key Tab`, then wait for data-peek=true. `$C shell` reports History focused. `$C press --key Escape` hides it and returns focus to Sidebar.
- **Themes.** `$C click --role link --name Settings`, then `$C click --section Appearance --role radio --name Noise`; `$C wait --css html --attr-is data-theme=noise`; `$C settings`; `$C reload`; repeat the wait. Repeat for Gradient and Graphite. Capture each theme pinned, hidden, and peeking.
- **Mounted draft.** In Cleanup, tab Prompt and test, fill Cleanup prompt, navigate to History and back. The draft is unchanged. `$C shell` reports one h1 with the current page name.
- **Chart.** Configure both models, record and deliver one dictation, navigate to Analytics, then hover the last bar with `$C hover --css '[data-slot="chart-bar"] >> nth=-1'`; `$C shell` reports opacity 1 on the hovered bar and on empty bars, and 0.36 on the other bars. Capture `$C screenshot --path analytics/hover.png` with the tooltip visible.
- **Sticky toolbar shadow.** In a fresh `$C launch --instance sticky --model-count 60`, run `$C doctor --instance sticky`, `$C configure-models --instance sticky`, and `$C click --role link --name "Speech to text" --instance sticky`. `$C style --css '.shell-page:not([hidden]) [data-slot="sticky-bar"]' --prop box-shadow --instance sticky` is `none`. Hover Search models, scroll 900 with `$C scroll --dy 900 --instance sticky`, then `$C shell --instance sticky` waits for the shadow transition. Read the shadow again; it has the border and floating shadow. `$C rect --css '.shell-page:not([hidden]), .shell-page:not([hidden]) [data-slot="sticky-bar"]' --instance sticky` shows equal top edges. Scroll -900, then `$C wait --css '.shell-page:not([hidden]) [data-slot="sticky-bar"]' --style-is box-shadow=none --instance sticky` confirms the shadow disappears. The transition duration from `$C style --css '.shell-page:not([hidden]) [data-slot="sticky-bar"]' --prop transition-duration --instance sticky` is `0.2s`. Capture both states and `$C stop --instance sticky`.
- **Proof.** Keep settings reads, shell measurements, screenshots, and actions.jsonl. Stop the instance after the run.

- **Chart selection reset.** With recorded usage, hover the last chart bar and wait for `$C wait --css '[data-slot="chart-bar"][data-on]' --count 1`. `$C rect --css '[data-slot="chart-tip"]'` reports a bottom 8 px above the top from `$C rect --css '[data-slot="chart-bar"][data-on]'`, and the active bar keeps its full height instead of 3 px. A tip at x=8, y=8 means it lost its bar. Capture the active tooltip. Click the Requests radio with `$C click --role radio --name Requests --loose`; both `[data-slot="chart-bar"][data-on]` and `[data-slot="chart-tip"]` must have count 0. Hover again, open Date range, select All time, and repeat both count checks. Capture the metric and range results.

## Gotchas

- Groups, Command+, , theme radios, pin, pointer and keyboard peek, a retained Prompt draft, and chart hover re-run on `2677182`.
- Proven on `4ed72e2` with run `shell-smoke-20261201-033430`: the theme/sidebar matrix, keyboard peek, Escape, reload persistence, retained Prompt draft, Analytics hover, and request dialog. All PNGs were inspected.

- The isolated app is invisible and does not draw native traffic lights into renderer screenshots. No test covers native macOS traffic-light placement or the Windows and Linux caption colors. Check them in a visible window.
- The launch replaces paste with clipboard-only delivery, the microphone with a fake tone, providers with local fake HTTP, and the Accessibility grant with a simulated state.
- A screenshot disables animation, but the edge peek starts after a short delay. Always wait for data-peek=true first.
- Appearance is a radiogroup `Theme` with three radios. Pick the named radio; ArrowRight on a focused radio moves the selection and saves.
- The content scrolls inside the card. Full-page screenshots do not expand that scroll container; hover a chart or control to bring it into view.
- Reduced motion disables animation and press scaling. The same controls, focus paths, and persisted state remain available.

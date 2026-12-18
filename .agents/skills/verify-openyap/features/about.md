# About OpenYap

About shows the app icon, version and build date, update status, project and author links, and the MIT license. It opens inside the main window, with Settings selected and a breadcrumb back.

## Sub-features

- `about-entry` opens from Settings, the tray, or the macOS application menu without adding a sidebar row.
- `about-identity` shows the app version with an en-US build date, tagline, and author copyright.
- `about-updates` shows update status, the check button, and the reason updates are unavailable.
- `about-links` opens the named project, author, and license destinations in the system browser or email app.
- `about-themes` follows Gradient, Graphite, and Noise.

## How to get to it (user POV)

- Open Settings and click About OpenYap in the About section.
- Click the menu bar icon and choose About OpenYap.
- Choose OpenYap → About OpenYap in the application menu.
- Click Settings above the About heading to return.

## Driving it with control-openyap

Preconditions: Build, `$C launch`, `$C doctor`, and `$C configure-models`.

- **Settings entry.** `$C click --role link --name Settings`, then `$C hover --role button --name "See what is sent"` and `$C wait --role button --name "See what is sent" --in-viewport`. Capture `$C screenshot --path about/settings-entry.png` and `$C snapshot --section About --path about/settings-entry.aria.txt`. The row has a small app icon, version and build date, and a chevron. Share anonymous usage and See what is sent remain beneath it.
- **Page.** `$C click --role link --name "About OpenYap" --loose`, then `$C wait --role heading --name About`. `$C snapshot --path about/page.aria.txt` lists the OpenYap and Author regions (`--section OpenYap` and `--section Author`), eight link buttons, and MIT License. `$C attr --css '[data-slot="sidebar-footer"] a[href="#settings"]' --attr aria-current` returns `page`. `$C count --css '[aria-label="Main"] a[href="#about"]'` returns `0`.
- **Development update state.** `$C wait --section "About OpenYap" --role button --name "Check for updates" --disabled` passes and `$C text --section "About OpenYap"` includes Updates are off in development builds. The version line has no build number.
- **Return.** `$C click --css 'header a[href="#settings"]'`, then `$C wait --role heading --name Settings`.
- **Themes.** In Settings, `$C click --section Appearance --role radio --name Graphite`, then open About from its row. `$C wait --css html --attr-is data-theme=graphite`, `$C screenshot --path about/graphite.png`. Return through the breadcrumb and repeat for Noise and Gradient. Capture `$C settings` after each selection.
- **Tray entry.** Start then cancel recording from the pill to capture a tray rebuild, then `$C tray`. Its final group is About OpenYap and Quit OpenYap. `$C close-window`, `$C tray --id about`, `$C wait --role heading --name About`, and `$C windows` prove it reopens the page.
- **Application entry.** `$C click --css 'header a[href="#settings"]'`, `$C app-menu --id about`, then `$C wait --role heading --name About`. `$C app-menu` lists Services, Hide, Hide Others, Show All and Quit under OpenYap, plus File, Edit, View, Window and Help. Help holds Show Logs. See [logs.md](./logs.md).
- **Proof.** Capture `$C screenshot --path about/gradient.png` and `$C snapshot --path about/page.aria.txt`. Hover MIT License and capture `$C screenshot --path about/footer.png` if the page scrolls. Run `$C stop` to retain actions and final state.

## Gotchas

- Pages stay mounted, so `--section About` on the About page reads the hidden Settings section of that name. Scope the page with `--section "About OpenYap"`.
- Settings remains the active sidebar link on About. Scope sidebar assertions to its footer because the breadcrumb is also named Settings.
- Link buttons deliberately send a registered ID over IPC, never a renderer-provided URL. Unit tests verify destinations and rejection of unknown IDs. Clicking these controls launches real external apps, so the isolated visual run does not click them.
- Renderer screenshots cannot capture native tray or application menus in the invisible background instance. Keep the driver menu output as evidence.
- The build date is injected by the build, so it changes on rebuild. Version comes from the existing updater snapshot.

# Main window shell

- `$C shell` reports the card, the theme, the sidebar and the focused element. With the sidebar hidden, the card spans the window.
- Peek with `$C hover --testid sidebar-edge`, or hide the sidebar and press Tab. Wait for `$C wait --css '[data-slot="sidebar-wrapper"]' --attr-is data-peek=true` before a screenshot. To leave a peek, hover a control in the page: the header is a drag region. While a sidebar item has visible keyboard focus that does not close it: press Escape, or Tab out of the sidebar with the pointer already off it.
- About has no sidebar row. It keeps Settings selected.
- `Open at login` stays in memory here and never changes the login items, so `restart` resets it.
- `--model-count 60` gives a model page long enough to scroll under its sticky toolbar.
- Check a change of look in the three themes, and with the sidebar pinned, hidden and peeking.

Not proven here: the native window buttons and caption colours, which a renderer screenshot leaves out.

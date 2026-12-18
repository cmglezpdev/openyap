# shadcn-audit notes

OpenYap's notes for the global `shadcn-audit` skill (github.com/cmglezpdev/fleet).

## Out of scope

`src/renderer/pill/`. The pill is a 30 px floating window with its own drawing, its own CSS and no Tailwind, so that it starts fast. It shares no component with the app window.

## Lint

`pnpm lint` runs `scripts/check-ui.mjs` on every app window file. In the audit, run it on the audited files instead:

```sh
node scripts/check-ui.mjs <file>...
```

Add `src/renderer/app/globals.css` when it changed: a CSS rule is matched only against classes in the `.tsx` files you pass. Report each line it prints. Its message names the kind and the fix.

It already checks these, so reviewers do not report them:

- `control-css`: its `control-css` and `app-wide-css` lines.
- `variant-rebuild`: its `call-site-look` lines. Any look class on a `components/ui` component (colour, border, radius, shadow, padding, type, a control's height) fails lint.
- The rule-based part of `hand-made-widget`: native controls (`raw-control`), widget roles and `aria-pressed`, `aria-selected` or `aria-checked` (`hand-made-role`), and `title` hints (`title-hint`).
- Colour literals in `className`, `style` and CSS outside the `:root` and `[data-theme]` blocks (`colour`).

Reviewers still report `broken-composition`, `theme-bypass` and the `hand-made-widget` cases lint cannot see.

`scripts/check-ui.allow.json` lists the script findings the user kept, each with its reason, and the script skips them. Nothing it lists is a finding. When the user keeps a script finding, add it there, not to the list below.

## Own drawing

The window drag area, the sidebar edge that opens the peek, tab icon animations, the raw and clean word diff, theme previews, page transitions, and their CSS.

## Accepted design choices

None yet.

## Screenshots

Take them with the `verify-openyap` skill.

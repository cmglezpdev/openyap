# OpenYap

Electron dictation app. Setup and commands are in `README.md`, and the design notes are in `docs/`. Use English for identifiers, commits, docs and product copy. Keep changes working in Codex and Claude Code.

`docs/prototypes/` holds throwaway HTML mockups that only need to look right, and `docs/evidence/` holds captured output. Code reviews, lint and audits skip both.

## UI components

Build the app window (`src/renderer/app`) from the components in `src/renderer/app/components/ui`, imported from `@/components/ui/...`. They start as shadcn/ui components, and we own them: each file holds how that component looks and moves everywhere in OpenYap. To change every button, edit `button.tsx`. To change a colour, a radius, a shadow, a curve or the control text size, edit its token in `globals.css`.

- Do not repaint a component where it is used. A call site may set position, margin, width and grid placement. Colour, text, border, radius, shadow, padding and control height belong to the component. When a screen needs another look, add or change a variant or size in the component file.
- Do not style a component from `globals.css` with a class or a `[data-slot]` selector. That CSS is outside a layer, so it overrides the variants. `globals.css` holds the tokens, the themes, the shared utilities (`press`, `popup`, `text-shimmer`), keyframes, and drawing that no component does.
- Every colour is a token in `:root` or `[data-theme='...']`, and a new theme only sets tokens.
- When a control is missing, add it with `pnpm dlx shadcn@latest add <name>` (list: https://ui.shadcn.com/docs/components), then edit it to match the others. Never pass `--overwrite`, and answer no when the command offers to replace an existing file: our edits live there. Delete the parts the app does not use.

The pill (`src/renderer/pill`) is a separate window with its own CSS and no shadcn.

`/shadcn-audit` (Codex: `$shadcn-audit`) reviews the changed app window files for hand-made controls and for components repainted outside `components/ui`. Only the user runs it, because it starts two reviewers per block of changed files. When a change touches the app window's UI, end your report by reminding the user to run it, and do not run it yourself.

## Skill folders

Project skills live in `.agents/skills/<name>/`, where Codex reads them. `.claude/skills/<name>` is a relative symlink to that folder for Claude Code. `agents/openai.yaml` with `allow_implicit_invocation: false` and `disable-model-invocation: true` keep a skill user-only in both.

## Verification

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you commit. To prove a UI change in the running app, use the `verify-openyap` skill.

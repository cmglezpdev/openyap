# OpenYap

Electron dictation app. Setup and commands are in `README.md`, and the design notes are in `docs/`. Use English for identifiers, commits, docs and product copy. Keep changes working in Codex and Claude Code.

## UI components

Build the app window (`src/renderer/app`) from the shadcn/ui components in `src/renderer/app/components/ui`, imported from `@/components/ui/...`. When a control is missing, add it with `pnpm dlx shadcn@latest add <name>` (list: https://ui.shadcn.com/docs/components) instead of writing one. Files in `components/ui` come only from that command. Change one by hand only to fix a real bug, and note it in `.agents/skills/shadcn-audit/accepted.md`.

Style a component in this order: a theme token, a variant or size it already has, a small component in the feature folder that wraps it, Tailwind classes at the call site. Do not style it from `globals.css` with a class or a `[data-slot]` selector: that CSS is outside a layer, so it overrides the variants and every Tailwind class. `globals.css` holds the tokens, the themes, keyframes, app-wide motion and the drawing that no component does. Every colour is a token in `:root` or `[data-theme='...']`, and a new theme only sets tokens.

The pill (`src/renderer/pill`) is a separate window with its own CSS and no shadcn.

`/shadcn-audit` (Codex: `$shadcn-audit`) reviews the changed app window files for hand-made controls and for styling outside variants and tokens. Only the user runs it, because it starts two reviewers per block of changed files. When a change touches the app window's UI, end your report by reminding the user to run it, and do not run it yourself.

## Skill folders

Project skills live in `.agents/skills/<name>/`, where Codex reads them. `.claude/skills/<name>` is a relative symlink to that folder for Claude Code. `agents/openai.yaml` with `allow_implicit_invocation: false` and `disable-model-invocation: true` keep a skill user-only in both.

## Verification

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you commit. To prove a UI change in the running app, use the `verify-openyap` skill.

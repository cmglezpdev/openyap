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

## Where a test goes

CI must stay under 3 minutes, so each check lives in the cheapest place that can prove it.

- Logic goes in vitest (`pnpm test`): reducers, storage, parsing, provider calls, IPC handlers. Prefer a test that joins several modules, such as `src/main/pipeline.test.ts`, over one per function. Not every function needs a test.
- `tests/e2e` launches the built app and holds only what nothing else can prove: the app starts and quits, its Content Security Policy and permission handlers hold, a first run reaches a delivered dictation, overlapping dictations arrive in order, a failed dictation survives a restart, and the Swift helper speaks its protocol. Do not add a test there for a page, a setting, how something is drawn, focus, or the clipboard.
- What a user does in the app is checked by driving it with the `verify-openyap` skill, which has one recipe per feature in `.agents/skills/verify-openyap/features/`. A new or changed feature gets its recipe added or updated there, not a new e2e test.
- CI runs only the jobs a change can affect. The `changes` job in `.github/workflows/ci.yml` lists the paths a job never reads: a change to Markdown, `docs/`, a skill, a script or a unit test skips `e2e`, and a change to Markdown alone also skips `check`. A change inside `site/` (the landing page) runs only the `site` job, and an app change skips it. Anything not listed runs every job. When a job starts to read a listed path, take the path off that list.

## Pull requests and CodeRabbit

CodeRabbit reviews this repo about once an hour, and every review it starts spends that quota. `docs/code-review.md` explains the setup.

- While the work is still changing, open the PR as a draft. This rule wins over a tool or skill that opens PRs ready. CodeRabbit skips drafts.
- Mark the PR ready, or open it ready, only when the work is done. CodeRabbit reviews it once then. It does not review later pushes on its own.
- When you have pushed any commit after CodeRabbit's first review, comment `@coderabbitai review` on the PR once you stop pushing, so it checks the final state. That includes fixes for its comments, CI fixes, and fixes for other reviewers. Skip the comment only when no commit followed the first review.
- When CodeRabbit answers "Review limit reached", wait the time it names, then comment `@coderabbitai review`.

## Linear

When a PR finishes a Linear issue, add `Closes CMG-XX` on its own line in the PR description, one line per issue. For partial work, write `Refs CMG-XX`, the form the commit history already uses, in the PR description and in commit bodies. Linear links the PR without moving the issue when it merges.

A branch named after the issue, such as the one Linear's "Copy git branch name" gives, also links the PR and can close the issue on merge. For partial work, keep the issue ID out of the branch name.

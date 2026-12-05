# OpenYap

Electron dictation app for macOS. Setup and commands are in `README.md`. Write code, commits, docs and UI copy in English. Keep changes working in Codex and Claude Code.

## App window UI

Each control in the app window comes from `src/renderer/app/components/ui`, and that file owns the control's look everywhere. To change a look, edit the component or its token in `globals.css`. When a screen needs a look the component lacks, add a variant or a size to the component. `pnpm lint` rejects a call site that repaints a component.

Add a missing control with `pnpm dlx shadcn@latest add <name>`. Never let it overwrite an existing file, because our edits live there.

## Tests

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you commit.

Put logic in vitest. Prefer one test that joins several modules, such as `src/main/pipeline.test.ts`, over one test per function. Not every function needs a test.

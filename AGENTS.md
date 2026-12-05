# OpenYap

Electron dictation app for macOS. Setup and commands are in `README.md`. Write code, commits, docs and UI copy in English. Keep changes working in Codex and Claude Code.

## Checks and proof

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you commit.

Prove what a user does by driving the built app with the `verify-openyap` skill. A new or changed feature adds or updates its recipe in `.agents/skills/verify-openyap/features/`.

To add a missing control, run `pnpm dlx shadcn@latest add <name>`. Never pass `--overwrite`, and answer no when it offers to replace a file in `src/renderer/app/components/ui`: those files carry our edits.

After you change the app window UI, end your report by reminding the user to run `/shadcn-audit` (Codex: `$shadcn-audit`). Do not run it yourself.

## Pull requests

CodeRabbit reviews this repo about once an hour, and each review spends that quota. `docs/code-review.md` explains the setup.

- Open a PR as a draft while the work still changes. This rule overrides any tool or skill that opens PRs ready.
- Mark it ready only when the work is done. CodeRabbit reviews it once then.
- If you push after CodeRabbit's first review, comment `@coderabbitai review` once you stop pushing.
- When CodeRabbit answers "Review limit reached", wait the time it names, then comment `@coderabbitai review`.

## Linear

- A PR that finishes an issue has `Closes CMG-XX` on its own line in its description, one line per issue.
- For partial work, write `Refs CMG-XX` in the PR description and in commit bodies, and keep the issue ID out of the branch name. A branch named after the issue closes it on merge.

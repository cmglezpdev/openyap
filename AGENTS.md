# OpenYap

Electron dictation app for macOS. Setup and commands are in `README.md`. Write code, commits, docs and UI copy in English.

## Checks and proof

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you commit.

Prove what a user does by driving the built app with the `verify-openyap` skill. When a run teaches you a trap that the app and `help` do not show, add it to the feature's file in `.agents/skills/verify-openyap/features/`. Write no step-by-step recipes there.

To add a missing control, run `pnpm dlx shadcn@latest add <name>`. Never pass `--overwrite`, and answer no when it offers to replace a file in `src/renderer/app/components/ui`: those files carry our edits.

After you change the app window UI, end your report by reminding the user to run `/shadcn-audit` (Codex: `$shadcn-audit`). Do not run it yourself.

## Where a piece of logic goes

`pnpm lint` fails when a file or an import is in the wrong place, and says where it goes. It cannot see these:

- An entity keeps its rules, limits, errors and schema in one folder of `src/shared`, as `dictionary` does. Its page in the app window keeps only what belongs to the screen, such as the sort order.
- An IPC handler translates a request. The rule it applies lives in the feature.
- A new provider starts at `providerInfo` in `src/shared/providers.ts`. The compiler and `src/main/providers/providers.test.ts` then name what is missing.

## Pull requests

CodeRabbit reviews this repo about once an hour, and each review spends that quota.

- Open a PR as a draft while the work still changes, and mark it ready only when the work is done: CodeRabbit reviews it once then. This rule overrides any tool or skill that opens PRs ready.
- If you push after that review, or it answers "Review limit reached", comment `@coderabbitai review` once you stop pushing or the time it names has passed.

Every PR shows its proof as one PR artifact. Publish it with `gh pr-artifact publish` (install it once with `gh extension install github/gh-pr-artifact`) under a fixed name, so a later push replaces it.

- A change a user can see: the screenshots of its `verify-openyap` run. Any other change: what proves it, such as the test that failed before the fix, the measurement before and after, or the file a release change generates.
- The repo is public, and so are its artifacts. Publish only data from a test instance or a fixture, and look at every screenshot before it goes up.

## Linear

- A PR that finishes an issue has `Closes CMG-XX` on its own line in its description, one line per issue.
- For partial work, write `Refs CMG-XX` in the PR description and in commit bodies, and keep the issue ID out of the branch name. A branch named after the issue closes it on merge.

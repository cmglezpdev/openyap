# OpenYap

Electron dictation app for macOS. Setup and commands are in `README.md`. Write code, commits, docs and UI copy in English. Keep changes working in Codex and Claude Code.

## Checks and proof

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you commit.

Prove what a user does by driving the built app with the `verify-openyap` skill. A new or changed feature adds or updates its recipe in `.agents/skills/verify-openyap/features/`.

To add a missing control, run `pnpm dlx shadcn@latest add <name>`. Never pass `--overwrite`, and answer no when it offers to replace a file in `src/renderer/app/components/ui`: those files carry our edits.

After you change the app window UI, end your report by reminding the user to run `/shadcn-audit` (Codex: `$shadcn-audit`). Do not run it yourself. The skill is global, from github.com/cmglezpdev/fleet, and reads this project's notes in `.agents/shadcn-audit.md`.

## Code layout

`src/main` holds one folder per feature and one folder per adapter. `index.ts` is the only file at its root. It builds every part and passes each part what it needs.

- Features: `capture` (the hotkeys and the pill drive a recording), `dictation` (the session state machine, with no Node or Electron imports), `history`, `hotkeys`, `models` (a recording goes through the saved models), `telemetry` and `updates`.
- Adapters: `http` (requests with a time limit), `platform` (the macOS helper), `providers` (model APIs), `secrets` (API keys), `storage` (SQLite and the settings file), `windows`, and `ipc` (the channels to both windows).
- `app` holds what belongs to the process: environment variables, the login item, permission prompts and shutdown.

Put a new file in the folder of its feature. `pnpm lint` fails when another file sits at the root of `src/main`, and when a folder there is missing from the list in `scripts/lint-rules.mjs`.

`src/preload` has one entry per window, `app.ts` and `pill.ts`. `src/renderer/app` has one folder per page. `src/shared` holds the types and schemas that cross a process boundary, and the entities that both processes use. An entity has its own folder there, such as `dictionary`, `cleanup` and `secrets`.

## Where a piece of logic goes

- An entity keeps its rules, limits, errors and schema in one folder of `src/shared`, as `dictionary` does. Its page in the app window keeps only what belongs to the screen, such as the sort order.
- A schema goes in the file or the folder of its domain in `src/shared`, such as `models` or `dictionary/schema`. `settings.ts` only joins them.
- A limit or a timeout goes in the limits object of its domain, such as `dictionaryLimits` or `providerTimeouts`. Schemas and screens read the number from there.
- An error message goes in the `errors.ts` of its folder. Every folder of `src/main` that creates an error has one.
- A helper that belongs to no domain goes in `src/shared/lib`, or in `src/renderer/app/lib` when only the app window uses it.
- An IPC handler translates a request. The rule it applies lives in the feature.

`pnpm lint` checks part of this with the rules in `scripts/lint-rules.mjs`. A new rule there adds its cases to `scripts/lint-rules.test.ts`.

- A caught value becomes text through `errorMessage`.
- A folder of `src/main`, and any other folder that has an `errors.ts`, creates every error with a written message there.
- `src/shared/lib` imports no domain file, and `src/shared` has no `types.ts`, `utils.ts` or similar catch-all file.
- An adapter other than `ipc` imports only types from a feature.
- A file that `scripts/dictation-model.mjs` loads imports values only from the files listed above it there.
- A `maxLength` or `minLength` in the renderer, and a `min`, `max` or `length` of a schema, reads its number from a limits object.
- The renderer compares nothing against a limit and imports no `errors` file of an entity. It asks the entity.
- No file named after an entity sits next to its folder in `src/shared`.
- Dates and numbers on screen are formatted with `src/shared/lib/format.ts`, which holds the locale. A new format passes Intl options to `dateFormat`, `calendarDateFormat` or `numberFormat`, never a pattern such as `'MMM d'`.
- Only `src/shared/dictionary/schema.ts` casts to `CheckedSections`. The compiler then refuses a `Dictionary` built from sections that no schema accepted.

## Adding a provider

A provider lives in four places. The compiler names the second and the third when the first is missing.

1. Its entry in `providerInfo`, in `src/shared/providers.ts`.
2. Its adapter in `src/main/providers`, a class that implements `Provider`. It hands out a `Transcriber` and a `Cleaner` for a model, and holds its own catalog parser, key check and cost reader.
3. Its line in the registry, `src/main/providers/index.ts`.
4. Its answers in the test server, `src/main/providers/test-server.ts`. A provider with a fixed URL also adds its host to `hostedApi` there, so its tests reach the local server.

## Pull requests

CodeRabbit reviews this repo about once an hour, and each review spends that quota.

- Open a PR as a draft while the work still changes. This rule overrides any tool or skill that opens PRs ready.
- Mark it ready only when the work is done. CodeRabbit reviews it once then.
- If you push after CodeRabbit's first review, comment `@coderabbitai review` once you stop pushing.
- When CodeRabbit answers "Review limit reached", wait the time it names, then comment `@coderabbitai review`.

### Proof on the PR

A PR shows its proof as a PR artifact, a Markdown or HTML page attached to the PR. Publish it with `gh pr-artifact publish` (install it once with `gh extension install github/gh-pr-artifact`).

- A change a user can see publishes the screenshots of its `verify-openyap` run, as that skill says.
- Any other change publishes what proves it:
  - A bug fix: the test that failed before the fix and passes after, with its output.
  - A performance change: the measurement before and after.
  - A refactor: a table of what moved where, and the proof that behavior stayed the same.
  - A release or CI change: the output it generates, such as the feed file, from a run that publishes nothing.
  - A decision between options: the options and the reason for the choice. An HTML mockup counts.
- Publish under a fixed name. A later push then replaces the artifact's content with a new version and adds no second artifact.
- The repo is public, and so are its artifacts. Publish only data from a test instance or a fixture, and look at every screenshot before it goes up.

## Linear

- A PR that finishes an issue has `Closes CMG-XX` on its own line in its description, one line per issue.
- For partial work, write `Refs CMG-XX` in the PR description and in commit bodies, and keep the issue ID out of the branch name. A branch named after the issue closes it on merge.

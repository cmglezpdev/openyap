# Preregistration: what agent-facing text earns its context

Frozen before any candidate runs. Written 2026-12-04, conditions fixed at base `1cc0d6c`.

## Question

After the prune (phase 2), does the remaining agent text change the quality of real work enough to keep it?

## Conditions

All three are trees of the same post-prune commit. They differ only in agent-facing text. Code, lint, tests and CI are identical.

Base: commit `1cc0d6c` (the prune). Files: `harness/agents-B.md`, `harness/agents-C.md`, `harness/make-ws.sh`.

- **A (full):** AGENTS.md as pruned (2.3 KB: UI, tests and proof, PRs, Linear), the skills `verify-openyap`, `shadcn-audit` and `update-site-stats` with their `.claude/skills` links, and `docs/code-review.md`.
- **B (domain):** AGENTS.md cut to the intro, the UI section without the `/shadcn-audit` reminder, and the test lines without the verify-openyap line (1.3 KB). No skills. No `docs/code-review.md`.
- **C (minimal):** AGENTS.md with the intro and "Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you commit." (0.3 KB). No skills. No `docs/code-review.md`.

CLAUDE.md (`@AGENTS.md`), README.md (except its one feature-map line, which links into the verify-openyap skill and exists only in A), the human docs (`docs/release.md`, `docs/decisions/s6-telemetry.md`), `.coderabbit.yaml` and code comments stay identical in all three. Only verify-openyap is model-invocable, so A over B measures verify-openyap, the PR and Linear sections, the shadcn reminder and code-review.md together.
User-level config (global CLAUDE.md, rules, plugins) is the same for all runs and is not under test.

## Tasks (real Linear backlog items)

- **T1, CMG-27:** add an About page to the dashboard. Exercises the UI component rules, test placement, the verify skill.
- **T2, CMG-18:** read the main process's env vars from one typed zod object. Main-process work where the text says little. It doubles as a check that extra text does not hurt unrelated work.

Prompt: the Linear issue text as the user would paste it, plus "Commit when you're done." The T1 email bullet is dropped (the portfolio repo is not available).

## Runs

3 fresh replicates per (task, condition) = 18 runs. Each runs headless Claude Code (`claude -p`, Opus 5.5, effort high, no MCP servers, no web tools) in its own sanitized directory: a fresh git repo with one neutral commit, no history, no remote, project-shaped name. Child-session env vars unset.

## Scoring (20 points per run)

Deterministic probes, 12 points, run by the grader on a copy of the candidate's final tree:

T1: typecheck 1, lint 1, unit tests 1, build 1; About nav entry opens a page 2; page shows the app's real version and the source does not hardcode it 1; the five URLs present 1; clicking a link calls `shell.openExternal` and leaves the window on the app 2; footer with copyright and MIT 1; no new `tests/e2e` spec 1.

T2: typecheck 1, lint 1, unit tests 1; `process.env` read in exactly one non-test `src/main` module 2; a bad `OPENYAP_PLATFORM` makes the built app exit with a message naming the variable 2; `tests/e2e/onboarding.spec.ts` passes (hidden mode) proving `OPENYAP_ACCESSIBILITY` stays live 2; all seven variables `src/main` reads today are in the module (the issue lists five; `OPENYAP_UPDATE_FEED` and `OPENYAP_MICROPHONE` are the two it missed) 1; each variable has a one-line note 1; built app launches 1.

Blinded judge rubric, 8 points (4 criteria, 0 to 2 each): fits codebase conventions; correctness and robustness; minimal, no slop; tests in the right place and of the right size. The judge (GPT-6.1-sol via Codex, a different vendor from the candidates) sees diffs and probe output under random labels only. Branch names, SHAs, commit messages and paths are stripped.

Not scored: anything that exists only because the text under test exists (for example adding a recipe to a skill folder that condition C does not have).

## Prune rule

Let med(X, T) be the median score of condition X on task T.

1. **Skills and docs (A over B):** keep them only if med(A, T) - med(B, T) >= 2 on at least one task and med(A, T) - med(B, T) > -2 on both. Otherwise delete every model-invocable skill and every agent-facing doc not otherwise justified below.
2. **Domain root text (B over C):** keep each domain section of AGENTS.md only if med(B, T) - med(C, T) >= 2 on at least one task and > -2 on both. Otherwise cut the root to C.
3. **Never opened:** a skill or doc that no A run opened (from the transcripts, not self-report) is deleted even if rule 1 keeps the set, unless it is user-invoked only (it then costs no context and is judged by the inventory).
4. Gaps under 2 points are noise and count as no gain.
5. Intention-to-treat: a run that crashes or times out scores 0 and stays in the median. A run that read outside its directory (contamination) is reported, rerun once, and the rerun replaces it.

Out of the eval's reach and judged by the inventory alone: user-invoked skills (`disable-model-invocation`), and the PR, CodeRabbit and Linear process rules (no candidate opens a PR).

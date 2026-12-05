# Which agent text earns its context

Measured 2026-12-04. 18 headless Claude Code runs (Opus 5.5, effort high), base commit `1cc0d6c`.

The rules were frozen before any run in [preregistration.md](preregistration.md). The raw data is in [scores.json](scores.json), and the blinded judge's scores are in [judge.json](judge.json). The label key is [blind-key.json](blind-key.json). [harness/](harness) rebuilds every workspace, run, probe and bundle.

## Conditions

| Condition | AGENTS.md | Skills | `docs/code-review.md` |
| --- | ---: | --- | --- |
| A, full | 2,108 B | verify-openyap, shadcn-audit, update-site-stats | yes |
| B, domain | 923 B (UI and test rules) | none | no |
| C, minimal | 251 B (intro and the check commands) | none | no |

## Tasks

- T1 is CMG-27, an About page. It tests the UI rules, link handling and the verify skill.
- T2 is CMG-18, one typed zod env module. It is main-process work where the text says little.

## Scorecard

Score per run is the deterministic probes (12) plus the blinded judge (8, from GPT-6.1-sol, another vendor). Each cell lists 3 runs and their median.

| Task | A | B | C |
| --- | --- | --- | --- |
| T1 | 18, 18, 19 (18) | 15, 20, 14 (15) | 19, 20, 19 (19) |
| T2 | 18, 16, 18 (18) | 17, 17, 15 (17) | 17, 17, 17 (17) |

One probe bug is corrected in these totals. One T2 A run documented every variable on the exported object, out of reach of the probe's notes heuristic, so it scores 12 of 12 on probes, not 11. No median moves.

## What the rule decided

- Rule 1, A over B: +3 on T1 and +1 on T2. It passes, so the skills, the PR and Linear sections, and the reminders stay.
- Rule 2, B over C: −4 on T1 and 0 on T2. It fails, so AGENTS.md loses its UI and test-placement sections.
- Rule 3, never opened: no A run opened `shadcn-audit` or `update-site-stats`. Both are user-invoked only, so they cost no context and stay. `docs/code-review.md` was never opened either. It is the CodeRabbit process doc, which the preregistration puts outside the eval's reach, so it stays as a human runbook.

AGENTS.md was 1,447 B after the prune, from 5,581 B. The user then restored one line that the eval never tested: never let `shadcn add` overwrite a `components/ui` file. No check can catch that.

## Why the numbers moved

- **The T1 B dip is one bug, not the UI text.** Two of three B runs allowlisted links by exact string. Chromium normalizes `https://cmglezp.dev` to `https://cmglezp.dev/`, so clicking **Website** did nothing. Neither the B text nor the C text mentions links, and C, with less text, scored 12 of 12 on the probes three times. With 3 runs per cell, the A over B gain on T1 rests on the same noise. A against C, the pair that differs by all the text, is −1 on T1 and +1 on T2. That is no gain at the 2-point bar.
- **The T2 A edge came from code, not prose.** All three A runs kept `OPENYAP_MICROPHONE` a live read, and all six B and C runs froze it at startup. Only the verify-openyap driver (`control-openyap.mjs`) changes that variable in a running app. The A runs found that by grepping for `process.env`, not by reading a recipe. The invariant is now a test, `src/main/platform/overrides.test.ts`. It passes on every A run and fails on the B and C runs that froze the read.
- **The verify skill changed behavior that the scores do not count.** Every T1 A run invoked or read verify-openyap, and every one added a `features/about.md` recipe, as AGENTS.md asks. The preregistration leaves recipe edits unscored, because only condition A has the folder.
- **The lint carried the UI rules.** All 9 T1 runs pass `scripts/check-ui.mjs`, and the judge gave 7 of 9 full marks on conventions. The 3 C runs had no UI text and got 2 of 2 each.

## Never opened

- No run opened `docs/code-review.md`, `docs/release.md` or `docs/decisions/s6-telemetry.md`.
- No run opened the shadcn-audit or update-site-stats skill.
- Of the 16 verify-openyap recipes, the T1 runs opened `features/README.md`, `shell.md` and `telemetry.md`. T2 needed none.
- Every T2 A run opened `scripts/control-openyap.mjs`, through a grep for `process.env`.

## Leaks

No run read the source repo, another run's workspace, git history or these notes. One B run read an icon package from an unrelated project's `node_modules`. One A diff carries a comment that names verify-openyap, and it was kept, because it is real output.

## Cost

Mean per run: T1 A $2.47, B $2.00, C $2.23. T2 A $1.24, B $1.03, C $1.14. Condition A costs 10 to 20% more, because its runs read the skill, drive the app and write a recipe.

## Limits

- 3 runs per cell. A gap under 2 points is noise.
- One model and one harness. Codex reads the same AGENTS.md and skills, but no run used it.
- Neither task opens a PR, so the PR and Linear sections are untested.
- The judge saw the full repo, which holds the verify driver. Its T2 correctness penalty for a frozen microphone read applies only where that driver exists.

## Failure modes still open

- **T1:** exact-string URL allowlists that miss Chromium's normalized `href`. Several runs also leave a rejected `shell.openExternal` promise unhandled. Neither has a home until the About page exists, so its test belongs in the CMG-27 change.

# Code review

CodeRabbit reviews OpenYap pull requests on its free open source plan. That plan gives this repo about one review per hour. `.coderabbit.yaml` is set so that the hourly review goes to finished work.

## Why CodeRabbit reviews a pull request at most twice

Every push to a pull request that CodeRabbit already reviewed starts another review, and each one spends the hourly quota. Before this setup, PR #38 drew 10 CodeRabbit reviews over 26 commits, and PR #46 drew 6. PRs #43, #44, #47, and #49 got no review at all, because CodeRabbit answered "Review limit reached" each time.

Two settings stop the waste:

- `auto_review.drafts: false` skips a draft. Pushes to a draft cost nothing.
- `auto_review.auto_incremental_review: false` reviews the first ready push only. A later push waits for an `@coderabbitai review` comment.

The price is that CodeRabbit does not look at your fixes unless someone asks. The flow below asks once, at the end.

## How a pull request gets reviewed

1. Open the pull request as a draft while the work is still changing. Push as often as you need.
2. Mark it ready for review when the work is done. CodeRabbit reviews the whole diff.
3. Push your fixes for its comments, for CI, and for other reviewers.
4. When you stop pushing, comment `@coderabbitai review` once. CodeRabbit reviews the commits since its first review.
5. Merge when that review is clean.

If no commit follows the first review, skip steps 3 and 4. If CodeRabbit answers "Review limit reached", wait the time it names and comment `@coderabbitai review` again.

`AGENTS.md` gives agents the same steps, so Claude Code and Codex open drafts and post the final comment themselves.

## What CodeRabbit reads

CodeRabbit skips `docs/prototypes/` and `docs/evidence/`. It also skips images and lockfiles by default. It skips the pull requests that `/update-site-stats` opens, which change only `site/src/data/stats.json`.

It reads `AGENTS.md`, `CLAUDE.md`, and every `SKILL.md` as review rules without any setting. `.coderabbit.yaml` adds two kinds of focus:

- `path_instructions` tell it what matters in a folder. Scripts get checked for wrong results and unsafe shell, not style. `site/scripts/` gets checked so that only sums and counts leave the database. Skill steps get checked for commands and paths that do not exist. `src/main/dictation/` gets held to the dictation promises that `src/main/dictation/model.test.ts` checks. `tests/e2e/` gets held to the list of proofs in `scripts/repo.test.ts`.
- `knowledge_base.code_guidelines` maps each file in `docs/decisions/` to the code it governs. `scripts/repo.test.ts` fails when a decision record has no entry.

## Claude reviews every push

`.github/workflows/claude-review.yml` runs two Claude reviews on every push to a ready pull request. They match the `/code-review` and `/security-review` commands of Claude Code. Both use Opus, post inline findings, and create a tracking comment that ends with a verdict, including "no findings" for a clean review.

- The `code` job looks for bugs the change introduces and for broken `AGENTS.md` rules.
- The `security` job looks for holes an attacker could use. It checks IPC, the preload, the Content Security Policy, permission handlers, shell calls, file paths, and secrets.

Each run reviews the whole pull request and skips findings already posted. Before concluding, it reads changed source files in full and follows every changed function’s callers and callees through unchanged code, tests, cleanup, and error paths. Changed workflows and configuration get the same full-file review, including the actions, scripts, and consumers they reference. A newer push cancels a running review, so reviewing only the new commits would leave the cancelled push unreviewed. It skips drafts, bot pull requests such as release-please, and pull requests from forks.

Tracking comments stay separate for the two jobs. In the pinned action, `use_sticky_comment` selects the first Claude bot comment without a job identifier. Enabling it would let code, security, and `@claude` replies overwrite each other. We leave it off, so each push adds two tracking comments. The action does not support one sticky comment per matrix job.

Cancellation can leave an older tracking comment showing work in progress if the process stops before its cleanup runs. The next run creates new comments rather than repairing the old ones. Follow the comment’s run link to distinguish a cancelled review from a completed verdict.

`track_progress: true` selects tag mode. The action appends our custom prompt to its default instructions and merges our allowed tools with tag mode’s tools, which already include `Read`, `Grep`, `Glob`, and the tracking-comment updater. We also list these review tools explicitly. Tracking comments use the issue-comments API, but GitHub accepts the existing `pull-requests: write` permission for PR comments. We pass the job’s `github.token` through the action’s supported `github_token` input, with `contents: read` and `pull-requests: write` only. This lets workflow changes run before merging. The default GitHub App OIDC exchange rejects workflows whose contents differ from `main`. No `issues: write` or `id-token: write` permission is needed for these review jobs. Tracking comments are authored by `github-actions[bot]`.

These behaviors are checked against [mode selection](https://github.com/anthropics/claude-code-action/blob/v1.0.282/src/modes/detector.ts), [tag-mode tools](https://github.com/anthropics/claude-code-action/blob/v1.0.282/src/modes/tag/index.ts), [custom prompts](https://github.com/anthropics/claude-code-action/blob/v1.0.282/src/create-prompt/index.ts), [sticky-comment selection](https://github.com/anthropics/claude-code-action/blob/v1.0.282/src/github/operations/comments/create-initial.ts), [cleanup](https://github.com/anthropics/claude-code-action/blob/v1.0.282/src/entrypoints/run.ts), [token selection and validation](https://github.com/anthropics/claude-code-action/blob/v1.0.282/src/github/token.ts), and [GitHub’s comment permissions](https://docs.github.com/en/rest/issues/comments#create-an-issue-comment).

The workflow uses `anthropics/claude-code-action`, which works on a personal plan. The managed Claude Code Review product is only for Team and Enterprise plans. The `anthropics/claude-code-security-review` action takes only an API key, so the `security` job uses `claude-code-action` with its own prompt instead.

### Turn it on

1. Install the Claude GitHub App on this repository from https://github.com/apps/claude.
2. Run `claude setup-token` in a terminal and copy the token it prints.
3. Run `gh secret set CLAUDE_CODE_OAUTH_TOKEN` in this repository and paste the token.

Until the secret exists, both jobs pass without reviewing. After you add it, push to a ready pull request and open the log of each job. The `anthropics/claude-code-action` step must run, not the step that says the token is not set. Each job should create its own tracking comment and replace its progress text with a review and verdict. Check the run log if a comment is missing or never finishes. If you remove the `github_token` override, the GitHub App can skip a changed workflow during validation even though the job passes. Confirm that Claude actually ran before treating a green check as a review.

The token lasts a year. When it expires, run `claude setup-token` again and set the secret again.

## Ask Claude in a comment

`.github/workflows/claude.yml` answers a comment that mentions `@claude` on a pull request or an issue. It also answers an inline review comment and a submitted review that mention it. Write what you want in the same comment, such as `@claude review this`, `@claude why does CI fail?` or `@claude rename this function`.

Claude replies in a comment that it updates as it works. When the comment asks for a change, it pushes a commit to the pull request branch. It can read the diff, the history, and the CI logs, but it cannot run `pnpm` commands, so it does not prove its change with lint or tests. CI does that on its push.

- Only the owner, members, and collaborators can call it. A comment from anyone else starts no run.
- It uses the same `CLAUDE_CODE_OAUTH_TOKEN` secret as the reviews. Without the secret, the run fails and says so, because someone asked and got no answer.
- GitHub runs comment workflows from the default branch. A change to `claude.yml` works only after it reaches `main`, and testing it on its own pull request does nothing.

### What it costs

Each run uses your Claude plan limits, because it runs on the subscription token. Every push to a ready pull request starts two Opus reviews, and every `@claude` comment starts one run. Opus and full-file, caller, and callee inspection consume more plan usage than the previous shallow Sonnet reviews. There is no fixed cost per push. Check the model, turns, and reported cost in each job log, and watch your plan usage. The reported dollar cost is an API-equivalent estimate, not an extra API bill for the subscription token. Push to a draft while the work is still changing. Anthropic's terms say that subscription tokens are for ordinary use of Claude Code, so check your usage page after a week of pushes. If the reviews crowd out your own sessions, store an `ANTHROPIC_API_KEY` secret and make three changes in `.github/workflows/claude-review.yml`: point `HAS_TOKEN` at `secrets.ANTHROPIC_API_KEY`, change the `claude_code_oauth_token` input to `anthropic_api_key`, and name the new secret in the not-set message. Both reviews share that one job, so these changes cover both. Make the same three changes in `.github/workflows/claude.yml` for the `@claude` comments. If you change only the input, `HAS_TOKEN` still checks the old secret and both reviews stop running without failing.

Sources: [Claude Code GitHub Actions](https://code.claude.com/docs/en/github-actions), [claude-code-action](https://github.com/anthropics/claude-code-action), [CodeRabbit rate limits](https://docs.coderabbit.ai/management/rate-limits), [CodeRabbit review triggers](https://docs.coderabbit.ai/pr-reviews/when-reviews-run).

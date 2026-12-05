---
name: shadcn-audit
description: "Audit changed app window files for hand-made UI that a shadcn/ui component should replace, and for components repainted outside `components/ui`. A script checks what is mechanical, and two Sonnet reviewers read each block of files independently. Run only when the user asks, with /shadcn-audit (Claude Code) or $shadcn-audit (Codex). Optional argument: `all` for the whole app window, or file paths."
disable-model-invocation: true
---

# shadcn audit

The aim is one way to build each control: the component in `components/ui`. It starts as a shadcn/ui component and we edit it freely, so it holds its own look, motion, variants and sizes. Screens use it and never repaint it, and colours come from the tokens in `globals.css`. Then a new look is one edit in one file. The report must hold no false positives: every finding in it comes from the script, from two independent reviewers, or from one reviewer whose evidence you checked.

You orchestrate. Do not read the audited files yourself, except the lines a single reviewer cites (step 5). Do not edit files.

## What is out of scope

- `src/renderer/pill/`. The pill is a 30 px floating window with its own drawing, its own CSS and no Tailwind, so that it starts fast. It shares no component with the app window.
- What `src/renderer/app/components/ui/` looks like, and how it differs from what the shadcn CLI writes. Those files are ours.

## 1. Scope

With no argument, audit the app window files this branch changes against `main`, including uncommitted and untracked files:

```sh
base=$(git merge-base HEAD origin/main 2>/dev/null || git merge-base HEAD main)
{ git diff --name-only --diff-filter=d "$base"; git ls-files --others --exclude-standard; } \
  | sort -u | grep -E '^src/renderer/app/.*\.(tsx|css)$' | grep -v '/components/ui/'
```

With `all`, audit every file from `git ls-files 'src/renderer/app/*.tsx' 'src/renderer/app/*.css'`, still without `components/ui/`, and set the base to `none`. With paths, audit those files and keep the base. If the list is empty, say so and stop.

## 2. Script

`pnpm lint` runs `scripts/check-ui.mjs` on every app window file, so its findings block a commit. Run it once more:

```sh
node scripts/check-ui.mjs <file>...
```

Pass the app window files in the audit's scope, and add `src/renderer/app/globals.css` when it changed: a CSS rule is matched only against classes in the `.tsx` files you pass. With no files it checks every app window file. Report each line it prints as a finding, grouped by component (step 6). Its message names the kind and the fix. `scripts/check-ui.allow.json` lists the findings the user kept, and the script skips them. Reviewers do not report what the script reports.

## 3. Blocks

Only the `.tsx` files go to reviewers. The CSS is the script's job, and a reviewer greps it when a class needs it.

Count the lines of each file (`wc -l`). Reviewers read whole files, so size the blocks by file length:

- Total of 1000 lines or less: one block with every file.
- More: sort the files by path, so files in the same folder stay together, and fill blocks of at most 1000 lines in that order. Never split a file. A file longer than 1000 lines is a block of its own.

## 4. Two reviewers per block

For every block, start two reviewers with the same prompt. Neither knows about the other. Start every reviewer of every block at once, in one message, and wait for all of them.

The prompt is: "Read `.agents/skills/shadcn-audit/reviewer.md` and follow it." Then add the base commit (`$base` or `none`) and the block's file list, one path per line.

Model: Claude Sonnet at high effort.

- Claude Code: the `Agent` tool with `subagent_type: "general-purpose"`, `model: "sonnet"`, `effort: "high"`, `run_in_background: false`.
- Codex: T3 `delegate_task` with `target.providerInstanceId` `claudeAgent`, `target.model` `claude-sonnet-5-5`, `target.options.effort` `high`. Start them all, then follow the `next` value T3 returns.
- If neither tool is available, run the reviewers on the session model and say so in one line of the report.

## 5. Consensus

Each reviewer returns finding lines (format in `reviewer.md`). Two findings from the two reviewers of a block match when they name the same file, the same kind and the same component, and their line ranges overlap or lie within 3 lines of each other.

- Both reviewers report it: confirmed. If they suggest different fixes, read the cited lines and keep the fix whose evidence holds.
- One reviewer reports it: check it yourself. Read the cited lines of the audited file, of `globals.css` and of `components/ui`, and apply the rules in `reviewer.md`, including its list of what is not a finding. Keep it only if the evidence holds exactly as written. Otherwise drop it.
- Neither reports it: it does not exist. Do not look for more.

## 6. Report

Write in the user's language. Group by file, and group the script's `control-css` lines by component so that a migration can take one component at a time:

```
src/renderer/app/Example.tsx
- :42 [broken-composition] A gap on the ToggleGroup leaves its items with square corners. Evidence: toggle-group.tsx:71 `data-[spacing=0]:rounded-none`. Fix: set spacing={1} and drop gap-1.
```

Order: script findings, findings confirmed by both reviewers, then findings that one reviewer reported and you verified (mark these `(verified)`). Put `already-there` findings in one short list at the end. Then the counts: script findings, confirmed findings, single-reviewer findings kept and dropped, files clean. List clean files.

Finish with: "Reply `apply` to migrate these findings, or name the ones to leave as they are." When the user keeps a reviewer finding as a design choice, add it to the not-findings list in `reviewer.md` in the same change. When the user keeps a script finding, add it to `scripts/check-ui.allow.json` with the reason.

## Applying

Migrate one component at a time. Compare screenshots from the `verify-openyap` skill before and after. Move a look to the place that owns it, in this order: a token, the base of the component, a variant or size of the component, a new component in `components/ui`. Prefer one shared look over a new variant, and say which pixels change. Delete the CSS rule in the same change, because CSS outside a layer overrides every Tailwind class.

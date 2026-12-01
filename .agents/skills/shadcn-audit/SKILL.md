---
name: shadcn-audit
description: "Audit changed app window files for hand-made UI that a shadcn/ui component should replace, and for CSS that restyles shadcn components outside their variants and theme tokens. A script checks what is mechanical, and two Sonnet reviewers read each block of files independently. Run only when the user asks, with /shadcn-audit (Claude Code) or $shadcn-audit (Codex). Optional argument: `all` for the whole app window, or file paths."
disable-model-invocation: true
---

# shadcn audit

The aim is one way to build each control: a shadcn/ui component, styled by its variants and by the theme tokens in `globals.css`. Then a new theme changes every page, and a refactor changes one component. The report must hold no false positives: every finding in it comes from the script, from two independent reviewers, or from one reviewer whose evidence you checked.

You orchestrate. Do not read the audited files yourself, except the lines a single reviewer cites (step 5). Do not edit files.

## What is out of scope

- `src/renderer/pill/`. The pill is a 30 px floating window with its own drawing, its own CSS and no Tailwind, so that it starts fast. It shares no component with the app window.
- `src/renderer/app/components/ui/`, except in the vendor check (step 2).

## 1. Scope

With no argument, audit the app window files this branch changes against `main`, including uncommitted and untracked files:

```sh
base=$(git merge-base HEAD origin/main 2>/dev/null || git merge-base HEAD main)
{ git diff --name-only --diff-filter=d "$base"; git ls-files --others --exclude-standard; } \
  | sort -u | grep -E '^src/renderer/app/.*\.(tsx|css)$' | grep -v '/components/ui/'
```

With `all`, audit every file from `git ls-files 'src/renderer/app/*.tsx' 'src/renderer/app/*.css'`, still without `components/ui/`, and set the base to `none`. With paths, audit those files and keep the base. If the list is empty, say so and stop.

## 2. Script

Run it from the repo root. Leave out `--base` when the base is `none`. `--vendor` asks the shadcn CLI for its version of each component and needs the network (about 40 seconds).

```sh
node .agents/skills/shadcn-audit/check.mjs --base "$base" --vendor <every file in scope>
```

It prints one line per finding and marks it `new` (this branch wrote the line) or `already-there`:

| Kind             | What it found                                                                                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `raw-control`    | An HTML control (`<label>`, `<fieldset>`, `<table>`, ...) that has a shadcn component.                                                                                                                                                    |
| `hand-made-role` | An ARIA widget on a plain element (`role="alert"`, `aria-pressed`, ...).                                                                                                                                                                  |
| `title-hint`     | A `title` attribute instead of Tooltip.                                                                                                                                                                                                   |
| `colour`         | A colour literal in `className`, in `style`, or in CSS outside a token block (`:root`, `[data-theme='...']`).                                                                                                                             |
| `control-css`    | A CSS rule whose subject is a shadcn component: its `data-slot`, a class that the app puts on it, or an icon inside it.                                                                                                                   |
| `app-wide-css`   | A CSS rule on every instance of a component (`[data-slot='x']` alone) that sets more than motion. Motion, such as the press and popup springs, is allowed there. A look belongs to a token or to a variant.                               |
| `vendor`         | A file in `components/ui` that differs from what the CLI writes. The next `shadcn add` would erase the difference.                                                                                                                         |

A `raw-control` `<label>` around one shadcn control, with no state of its own, still counts: FieldLabel or Label does that job.

Drop the lines that `accepted.md` lists. Report the rest as they are, grouped by component (step 6). Reviewers do not report what the script reports.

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

Each reviewer returns finding lines (format in `reviewer.md`). Two findings from the two reviewers of a block match when they name the same file and their line ranges overlap or lie within 3 lines of each other.

- Both reviewers report it: confirmed. If they suggest different fixes, read the cited lines and keep the fix whose evidence holds.
- One reviewer reports it: check it yourself. Read the cited lines of the audited file, of `globals.css` and of `components/ui`, and apply the rules in `reviewer.md`, including its list of what is not a finding and `accepted.md`. Keep it only if the evidence holds exactly as written. Otherwise drop it.
- Neither reports it: it does not exist. Do not look for more.

## 6. Report

Write in the user's language. Group by file, and group the script's `control-css` lines by component so that a migration can take one component at a time:

```
src/renderer/app/Example.tsx
- :42 [broken-composition] A gap on the ToggleGroup leaves its items with square corners. Evidence: toggle-group.tsx:71 `data-[spacing=0]:rounded-none`. Fix: set spacing={1} and drop gap-1.
```

Order: script findings, findings confirmed by both reviewers, then findings that one reviewer reported and you verified (mark these `(verified)`). Put `already-there` findings in one short list at the end. Then the counts: script findings, confirmed findings, single-reviewer findings kept and dropped, files clean. List clean files.

Finish with: "Reply `apply` to migrate these findings, or name the ones to leave as they are." When the user keeps a finding as a design choice, add it to `accepted.md` in the same change, so no later audit reports it again.

## Applying

Migrate one component or one file at a time. The window must look the same after it: compare screenshots from the `verify-openyap` skill before and after. Move a look to the place that owns it, in this order: a theme token, a variant or size the component already has, a small component in the feature folder that wraps the shadcn one, Tailwind classes at the call site. Delete the CSS rule in the same change, because CSS outside a layer overrides every Tailwind class.

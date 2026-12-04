---
name: update-site-stats
description: "Regenerate the author's landing-page usage numbers and open a PR that changes only site/src/data/stats.json. Run only when the user asks."
disable-model-invocation: true
---

# Update site stats

1. Stop if `git status --porcelain site/src/data/stats.json` prints anything: the export below overwrites that file, and step 3 restores it from the last commit. Then run `pnpm --filter @openyap/site stats`. It reads aggregate usage from the local app database, never dictated text.
2. Compare `site/src/data/stats.json` with `git show origin/main:site/src/data/stats.json`. Show the old and new updated date and totals. Stop if the data is unchanged.
3. Move the change off this checkout, so the work here stays untouched. Use the JSON's `updated` date as `<date>`:

   ```sh
   cp site/src/data/stats.json "$TMPDIR/openyap-stats.json"
   git restore site/src/data/stats.json
   git fetch origin main
   git worktree add -b chore/site-stats-<date> "$TMPDIR/openyap-stats" origin/main
   cp "$TMPDIR/openyap-stats.json" "$TMPDIR/openyap-stats/site/src/data/stats.json"
   ```

4. In that worktree, commit only `site/src/data/stats.json` with `chore(site): update the author's stats to <date>`. Push and open a ready-for-review PR. Confirm its diff contains only that JSON file.
5. Remove the worktree with `git worktree remove "$TMPDIR/openyap-stats"` and give the user the PR link.

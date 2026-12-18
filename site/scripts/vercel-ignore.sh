#!/bin/sh
# Vercel's Ignored Build Step, run from site/ (the project's Root Directory).
# Exit 0 skips the deployment and exit 1 builds it. Vercel fails the deployment
# on any other code, so every git error below becomes a build.

# Production (main) always builds.
[ "$VERCEL_ENV" = production ] && exit 1

# A preview builds only when site/ changed since the branch's last successful
# deployment. After a force-push that commit can be gone, so fall back to main.
if [ -n "$VERCEL_GIT_PREVIOUS_SHA" ] && git cat-file -e "$VERCEL_GIT_PREVIOUS_SHA^{commit}" 2>/dev/null; then
  git diff --quiet "$VERCEL_GIT_PREVIOUS_SHA" HEAD -- . && exit 0
  exit 1
fi

# A branch's first deployment compares the whole branch with main.
# Vercel's clone has no remote, so fetch by URL. Its clone holds only the branch's
# last 10 commits, so deepen the branch too, or a longer branch never reaches main.
git fetch --quiet --depth=100 https://github.com/cmglezpdev/openyap.git main "$(git rev-parse HEAD)" || exit 1
base=$(git merge-base FETCH_HEAD HEAD) || exit 1
git diff --quiet "$base" HEAD -- . && exit 0
exit 1

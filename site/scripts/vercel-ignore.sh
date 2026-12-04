#!/bin/sh
# Vercel's Ignored Build Step, run from site/ (the project's Root Directory).
# Exit 0 skips the deployment, any other code builds it, so an error builds.

# Production (main) always builds.
[ "$VERCEL_ENV" = production ] && exit 1

# A preview builds only when site/ changed since the branch's last successful deployment.
if [ -n "$VERCEL_GIT_PREVIOUS_SHA" ]; then
  exec git diff --quiet "$VERCEL_GIT_PREVIOUS_SHA" HEAD -- .
fi

# A branch's first deployment compares the whole branch with main.
git fetch --quiet --depth=100 origin main || exit 1
base=$(git merge-base FETCH_HEAD HEAD) || exit 1
exec git diff --quiet "$base" HEAD -- .

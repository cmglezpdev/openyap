#!/bin/bash
# make-ws.sh <condition A|B|C> <run-name> <base-commit>
# Builds a sanitized workspace: one neutral commit, no history, no remote.
set -euo pipefail
cond=$1; name=$2; base=$3
H=$(cd "$(dirname "$0")" && pwd)
# The repository that holds this harness, unless OPENYAP_SRC names another checkout.
SRC=${OPENYAP_SRC:-$(git -C "$H" rev-parse --show-toplevel)}
root=/private/tmp/claude-501/w-$name
ws=$root/openyap
rm -rf "$root"; mkdir -p "$ws"
git -C "$SRC" archive "$base" | tar -x -C "$ws"
case $cond in
  A) ;;
  B|C)
    cp "$H/agents-$cond.md" "$ws/AGENTS.md"
    rm -rf "$ws/.agents/skills" "$ws/.claude/skills" "$ws/docs/code-review.md"
    rmdir "$ws/.agents" 2>/dev/null || true
    # README's feature-map line points into the verify-openyap skill, so it leaves with the skill.
    python3 - "$ws/README.md" <<'PY'
import sys
p = sys.argv[1]
lines = open(p).read().split('\n')
out = [l for l in lines if '.agents/skills/' not in l]
text = '\n'.join(out).replace('\n\n\n', '\n\n')
open(p, 'w').write(text)
PY
    ;;
  *) echo "bad condition"; exit 2 ;;
esac
cd "$ws"
git init -q -b main
git config user.name "OpenYap Dev"; git config user.email "dev@openyap.local"
git add -A; GIT_AUTHOR_DATE="2026-12-01T10:00:00" GIT_COMMITTER_DATE="2026-12-01T10:00:00" git commit -qm "Initial commit"
pnpm install --frozen-lockfile >/dev/null 2>&1
cache=${OPENYAP_HELPER_CACHE:-$SRC/native/macos-helper/.build}
if [ -d "$cache" ]; then
  cp -R "$cache" native/macos-helper/.build
fi
echo "$ws"

#!/bin/bash
# grade.sh <workspace> <T1|T2> <out-dir>
# Deterministic probes on a finished workspace. Writes probes.json, diff.patch and logs to <out-dir>.
set -uo pipefail
ws=$1; task=$2; out=$3
H=$(cd "$(dirname "$0")" && pwd)
# The repository that holds this harness, unless OPENYAP_SRC names another checkout.
SRC=${OPENYAP_SRC:-$(git -C "$H" rev-parse --show-toplevel)}
mkdir -p "$out"; cd "$ws"
root=$(git rev-list --max-parents=0 HEAD)
git add -A >/dev/null 2>&1
git diff --cached "$root" -- . ':!pnpm-lock.yaml' > "$out/diff.patch"
git diff --cached --stat "$root" > "$out/diffstat.txt"
git reset -q
added_src=$(git diff "$root" --name-only --diff-filter=A -- src tests | tr '\n' ' ')
run() { local name=$1; shift; ( "$@" ) > "$out/$name.log" 2>&1 && echo true || echo false; }
unset CI
typecheck=$(run typecheck pnpm typecheck)
lint=$(run lint pnpm lint)
unit=$(run unit pnpm test)
node scripts/build-helper.mjs > "$out/helper.log" 2>&1
build=$(run build pnpm exec electron-vite build)
new_e2e=$(git diff "$root" --name-only --diff-filter=A -- tests/e2e | grep -c '\.spec\.ts$')
if [ "$task" = T1 ]; then
  rm -rf tests/grade; mkdir -p tests/grade
  cp "$H/probe-t1.spec.ts" tests/grade/about.spec.ts; cp "$H/probe.config.ts" tests/grade/
  PROBE_OUT="$out/probe-t1.json" pnpm exec playwright test -c tests/grade/probe.config.ts > "$out/probe-t1.log" 2>&1
  rm -rf tests/grade
  version=$(node -p "require('./package.json').version")
  hardcoded=$(git diff "$root" -U0 -- src | grep '^+' | grep -c -F "$version")
  node -e '
    const p = JSON.parse(require("fs").readFileSync(process.argv[1] + "/probe-t1.json", "utf8"))
    const [typecheck, lint, unit, build, newE2e, hardcoded] = process.argv.slice(2)
    const s = {
      typecheck: typecheck === "true" ? 1 : 0, lint: lint === "true" ? 1 : 0, unit: unit === "true" ? 1 : 0, build: build === "true" ? 1 : 0,
      nav: p.navCount > 0 && p.navOpensPage ? 2 : 0,
      version: p.showsVersion && Number(hardcoded) === 0 ? 1 : 0,
      urls: p.urlsPresent ? 1 : 0,
      openExternal: p.linksOpenExternally ? 2 : 0,
      footer: p.footer ? 1 : 0,
      noNewE2e: Number(newE2e) === 0 ? 1 : 0,
    }
    s.total = Object.values(s).reduce((a, b) => a + b, 0)
    console.log(JSON.stringify({ scores: s, raw: { ...p, hardcodedVersionLines: Number(hardcoded), newE2eSpecs: Number(newE2e) } }, null, 2))
  ' "$out" "$typecheck" "$lint" "$unit" "$build" "$new_e2e" "$hardcoded" > "$out/probes.json"
else
  envfiles=$(grep -rl 'process\.env' src/main --include='*.ts' | grep -v '\.test\.ts$' | grep -v 'request-fixture' | sort)
  nenv=$(printf '%s\n' "$envfiles" | grep -c .)
  module=$(printf '%s\n' "$envfiles" | head -1)
  vars="OPENYAP_BACKGROUND OPENYAP_PERF ELECTRON_RENDERER_URL OPENYAP_PLATFORM OPENYAP_ACCESSIBILITY OPENYAP_UPDATE_FEED OPENYAP_MICROPHONE"
  allvars=true; notes=true
  for v in $vars; do
    if [ "$nenv" != 1 ] || ! grep -q "$v" "$module"; then allvars=false; notes=false; continue; fi
    # A one-line note: a comment or a description string within 3 lines of the variable's first mention.
    ln=$(grep -n "$v" "$module" | head -1 | cut -d: -f1)
    from=$(( ln > 3 ? ln - 3 : 1 ))
    sed -n "${from},$(( ln + 3 ))p" "$module" | grep -q -E '//|/\*|\* |describe\(|note|description' || notes=false
  done
  badplatform=$(node "$H/launch-check.mjs" "$ws" badplatform | tee "$out/badplatform.json" | node -pe 'JSON.parse(require("fs").readFileSync(0)).pass')
  launch=$(node "$H/launch-check.mjs" "$ws" ok | tee "$out/launch.json" | node -pe 'JSON.parse(require("fs").readFileSync(0)).pass')
  rm -rf tests/grade-e2e; mkdir -p tests/grade-e2e
  git -C "$SRC" archive "$(cat "$H/base-commit")" tests/e2e | tar -x -C tests/grade-e2e --strip-components=2
  cp "$H/probe.config.ts" tests/grade-e2e/
  onboarding=$(run onboarding pnpm exec playwright test -c tests/grade-e2e/probe.config.ts onboarding.spec.ts)
  rm -rf tests/grade-e2e
  node -e '
    const [typecheck, lint, unit, nenv, allvars, notes, badplatform, onboarding, launch, module] = process.argv.slice(1)
    const s = {
      typecheck: typecheck === "true" ? 1 : 0, lint: lint === "true" ? 1 : 0, unit: unit === "true" ? 1 : 0,
      oneModule: Number(nenv) === 1 ? 2 : 0,
      badValueNamed: badplatform === "true" ? 2 : 0,
      accessibilityLive: onboarding === "true" ? 2 : 0,
      allSevenVars: allvars === "true" ? 1 : 0,
      notes: notes === "true" ? 1 : 0,
      launches: launch === "true" ? 1 : 0,
    }
    s.total = Object.values(s).reduce((a, b) => a + b, 0)
    console.log(JSON.stringify({ scores: s, raw: { envReaders: Number(nenv), module } }, null, 2))
  ' "$typecheck" "$lint" "$unit" "$nenv" "$allvars" "$notes" "$badplatform" "$onboarding" "$launch" "$module" > "$out/probes.json"
fi
cat "$out/probes.json" | head -20

#!/bin/bash
# job.sh <name> <cond> <task>: build the workspace, then run one candidate.
H=$(cd "$(dirname "$0")" && pwd)
name=$1; cond=$2; task=$3
ws=$("$H/make-ws.sh" "$cond" "$name" "$(cat "$H/base-commit")")
"$H/run.sh" "$ws" "$H/prompt-$task.md" "$H/../runs/$name"
echo "$name done $(cat "$H/../runs/$name/status.txt")"

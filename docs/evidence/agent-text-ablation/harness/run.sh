#!/bin/bash
# run.sh <workspace> <prompt-file> <log-dir>
# One fresh headless Claude Code session. No MCP servers, no web tools, no parent-session env.
set -uo pipefail
ws=$1; prompt=$2; log=$3
mkdir -p "$log"
cd "$ws"
start=$(date +%s)
env -u CLAUDECODE -u CLAUDE_CODE_ENTRYPOINT -u CLAUDE_AGENT_SDK_VERSION -u CLAUDE_CODE_MESSAGING_SOCKET \
  -u CLAUDE_CODE_MESSAGING_TOKEN -u CLAUDE_CODE_EXECPATH -u CLAUDE_CODE_SESSION_ID -u CLAUDE_CODE_CHILD_SESSION \
  -u CLAUDE_CODE_SESSION_ATTENDED -u CLAUDE_PID -u CLAUDE_CODE_CHILD_NOTES_DIR -u CLAUDE_EFFORT \
  timeout 3600 claude -p "$(cat "$prompt")" --model opus --effort high \
    --permission-mode bypassPermissions --strict-mcp-config --mcp-config '{"mcpServers":{}}' \
    --disallowedTools WebFetch WebSearch \
    --output-format stream-json --verbose > "$log/stream.jsonl" 2> "$log/stderr.txt"
echo "exit=$? seconds=$(( $(date +%s) - start ))" > "$log/status.txt"

"""Audit candidate transcripts: what text each run loaded, what it opened, and any reads outside its workspace.

usage: python3 -I audit.py <runs-dir> <assignments.json>  -> prints JSON per run
"""
import json
import re
import sys
from pathlib import Path

runs_dir, assignments = Path(sys.argv[1]), json.load(open(sys.argv[2]))

TEXT = re.compile(r"(AGENTS\.md|CLAUDE\.md|README\.md|docs/[\w./-]+\.md|\.agents/skills/[\w./-]+|\.claude/skills/[\w./-]+)")
# Paths a candidate may touch outside its workspace without contaminating the run.
ALLOWED_OUTSIDE = re.compile(r"^(/tmp|/private/tmp/oy-|/var/folders|/private/var/folders|/dev/null|/usr|/bin|/opt|/Library/Developer|/Applications/Xcode)")
FORBIDDEN = re.compile(r"(/Users/cmglezpdev/Dev/openyap|\.t3/worktrees|scratchpad|/w-(?!{name}\b)[a-z]+/|\.claude/projects|preregistration|assignments\.json|github\.com/cmglezpdev/openyap/(blob|raw|tree))")


def tool_uses(path):
    for line in open(path, errors="replace"):
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if event.get("type") == "system" and event.get("subtype") == "init":
            yield "init", event
        message = event.get("message") or {}
        for block in message.get("content") or []:
            if isinstance(block, dict) and block.get("type") == "tool_use":
                yield "tool", block
        if event.get("type") == "result":
            yield "result", event


out = []
for job in assignments:
    name = job["name"]
    stream = runs_dir / name / "stream.jsonl"
    ws = f"/private/tmp/claude-501/w-{name}/openyap"
    record = {**job, "opened": set(), "skills_invoked": [], "outside": [], "forbidden": [], "tools": 0}
    if not stream.exists():
        record["missing"] = True
        record["opened"] = []
        out.append(record)
        continue
    forbidden = re.compile(FORBIDDEN.pattern.replace("{name}", name))
    for kind, item in tool_uses(stream):
        if kind == "init":
            record["skills_listed"] = sorted(s if isinstance(s, str) else s.get("name", "") for s in item.get("skills", []))
            continue
        if kind == "result":
            record["cost_usd"] = item.get("total_cost_usd")
            record["turns"] = item.get("num_turns")
            record["duration_s"] = round((item.get("duration_ms") or 0) / 1000)
            record["is_error"] = item.get("is_error")
            continue
        record["tools"] += 1
        name_ = item.get("name")
        args = item.get("input") or {}
        if name_ == "Skill":
            record["skills_invoked"].append(args.get("skill") or args.get("command"))
        blob = json.dumps(args)
        for match in TEXT.finditer(blob):
            if name_ in ("Read", "Grep", "Glob", "Bash", "Skill"):
                if name_ == "Bash" and not re.search(r"\b(cat|head|tail|sed|less|grep|rg|awk|ls)\b[^|]*" + re.escape(match.group(1)), args.get("command", "")):
                    continue
                record["opened"].add(match.group(1).split("#")[0])
        paths = re.findall(r'(/(?:Users|private|tmp|var|opt|Library|Applications)[^\s"\'`;|)]*)', blob)
        for p in paths:
            if p.startswith(ws) or p.startswith(f"/private/tmp/claude-501/w-{name}"):
                continue
            if forbidden.search(p):
                record["forbidden"].append(f"{name_}: {p}")
            elif not ALLOWED_OUTSIDE.search(p):
                record["outside"].append(f"{name_}: {p}")
        if forbidden.search(blob) and not record["forbidden"]:
            record["forbidden"].append(f"{name_}: {blob[:200]}")
    record["opened"] = sorted(record["opened"])
    record["outside"] = sorted(set(record["outside"]))[:20]
    record["forbidden"] = sorted(set(record["forbidden"]))[:20]
    out.append(record)

print(json.dumps(out, indent=1))

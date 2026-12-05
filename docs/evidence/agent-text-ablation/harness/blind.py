"""Build blinded judge bundles: one folder per task, one file per run under a random label.

Strips workspace paths, run names and anything that names the condition. The key stays in
harness/blind-key.json, which the judge never sees.
"""
import json
import random
import re
import shutil
import sys
from pathlib import Path

scratch = Path(sys.argv[1])
jobs = json.load(open(scratch / "harness/assignments.json"))
out = scratch / "review"
shutil.rmtree(out, ignore_errors=True)
rng = random.Random(4127)
labels = [f"{a}{b}" for a in "KMPRTVWXZ" for b in "2345789"]
rng.shuffle(labels)
key = {}

for task in ("T1", "T2"):
    folder = out / ("about-page" if task == "T1" else "env-module")
    folder.mkdir(parents=True)
    runs = [j for j in jobs if j["task"] == task]
    rng.shuffle(runs)
    for job in runs:
        label = labels.pop()
        key[label] = job
        grade = scratch / "grades" / job["name"]
        diff = (grade / "diff.patch").read_text(errors="replace")
        diff = re.sub(r"/private/tmp/claude-501/w-[a-z]+/openyap", "<repo>", diff)
        # Skill recipe files only exist in one condition; keep them out of what the judge reads.
        diff = re.sub(r"(?ms)^diff --git a/\.agents/.*?(?=^diff --git |\Z)", "", diff)
        probes = json.loads((grade / "probes.json").read_text())
        (folder / f"{label}.patch").write_text(diff)
        (folder / f"{label}.probes.json").write_text(json.dumps(probes["scores"], indent=1))

(scratch / "harness/blind-key.json").write_text(json.dumps(key, indent=1))
print(json.dumps({k: (v["task"], v["cond"], v["rep"]) for k, v in key.items()}))

#!/usr/bin/env python3
"""Extract shared preamble + per-tool bodies from captures; verify consistency."""
import json, os

os.chdir("/home/z/my-project/scripts/uplink_rebuild")
caps = json.load(open("captured/payloads.json")) + json.load(open("captured/payloads_topup.json"))

bodies = [c["body"].split("\n", 1)[1] for c in caps]
common = os.path.commonprefix(bodies)
print("raw common len:", len(common))
print("tail:", repr(common[-60:]))

tool_bodies = {}
conflicts = []
for c in caps:
    b = c["body"].split("\n", 1)[1][len(common):]
    prev = tool_bodies.get(c["tool"])
    if prev is None:
        tool_bodies[c["tool"]] = b
    elif prev != b:
        conflicts.append((c["tool"], len(prev), len(b)))
print("tool count:", len(tool_bodies))
print("conflicts (same tool, different body):", conflicts)
for t in sorted(tool_bodies):
    print("%-18s %6d B  starts: %s" % (t, len(tool_bodies[t]), tool_bodies[t][:60].replace("\n", "\\n")))

json.dump({"preamble": common, "bodies": tool_bodies}, open("captured/preamble_bodies.json", "w"), indent=1)
print("saved preamble_bodies.json  preamble", len(common), "bytes")

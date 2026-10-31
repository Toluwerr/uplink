#!/usr/bin/env python3
"""Capture exact admin/state shapes: session, agent, activity, cmds, events, queued.
Also visitor-namespace view + aiDetect responses."""
import json, time, urllib.request, urllib.error, uuid, threading

BASE = "https://t1jnh88qpc81-d.space-z.ai"
TOKEN = "glm-96fa14df95a351a2176d890d"
SID = "gl-2753915549-shp" + uuid.uuid4().hex[:6]
OUT = "/home/z/my-project/scripts/uplink_rebuild/captured/state_shapes.json"

def req(method, path, body=None, timeout=40, token=TOKEN, ua=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if token:
        r.add_header("x-link-token", token)
    if ua:
        r.add_header("User-Agent", ua)
    if data:
        r.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:
        return 0, repr(e)

shapes = {}

# session with beats
st, raw = req("POST", "/api/link/hello", {
    "sid": SID, "placeId": 2753915549, "placeName": "ShapeProbe",
    "universeId": 9271746647, "publicName": "Shape Probe",
    "jobId": "shape", "player": "UplinkProbe", "userId": 1,
    "displayName": "UplinkProbe", "executor": "probe", "transport": "request"})
print("hello:", st)
req("POST", "/api/link/event", {"sid": SID, "state": {
    "place": "ShapeProbe", "team": "none", "position": "1.5, 2.5, 3.5",
    "health": 84, "players": 15, "tools": ["Sword"]}})

# agent connect (with model)
st, raw = req("POST", "/api/agent/connect", {"model": "glm-4.7"}, ua="z-ai-cli/1.0")
print("agent connect:", st, raw[:150])
shapes["agent_connect"] = {"status": st, "body": raw}

# a tool call to generate activity/cmd (client tool -> queue, daemon answers)
res = {}
def caller():
    res["r"] = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}}, timeout=45)
th = threading.Thread(target=caller)
th.start()
deadline = time.time() + 15
while time.time() < deadline:
    st, raw = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (TOKEN, SID, int(time.time() * 1000)), timeout=15)
    if st == 200 and raw and raw.strip():
        nl = raw.find("\n")
        cid = int(raw[:nl])
        req("POST", "/api/link/result", {"sid": SID, "id": cid, "ok": True,
                                         "value": {"place": "ShapeProbe", "probe": True}})
        break
    time.sleep(0.4)
th.join(timeout=35)
print("tool call:", str(res.get("r"))[:200])
shapes["tool_call"] = {"resp": res.get("r", [None, "timeout"])[1][:400]}

# server-side tool (instant) for its activity shape
st, raw = req("POST", "/api/admin/tools", {"name": "list-sessions", "args": {}})
print("list-sessions:", st, raw[:200])
shapes["list_sessions"] = {"status": st, "body": raw[:800]}

# unknown tool / missing arg / no-client errors (as visitor with fresh namespace)
VT = "v-" + uuid.uuid4().hex
st, raw = req("POST", "/api/admin/tools", {"name": "nope"}, token=VT)
shapes["err_unknown_tool"] = {"status": st, "body": raw}
st, raw = req("POST", "/api/admin/tools", {"name": "get-player", "args": {}}, token=VT)
shapes["err_missing_arg"] = {"status": st, "body": raw}
st, raw = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}}, token=VT)
shapes["err_no_client"] = {"status": st, "body": raw}
st, raw = req("GET", "/api/admin/state", token=VT)
shapes["state_visitor_empty"] = {"status": st, "body": raw[:600]}
print("errors:", shapes["err_unknown_tool"], shapes["err_missing_arg"], shapes["err_no_client"])

# owner state (full shape)
st, raw = req("GET", "/api/admin/state?t=" + TOKEN)
shapes["state_owner"] = {"status": st, "body": raw}
d = json.loads(raw)
print("\nstate keys:", list(d.keys()))
print("session[0]:", json.dumps(d["sessions"][0], indent=1))
print("agent:", json.dumps(d.get("agent"), indent=1))
print("activity[0..2]:", json.dumps(d.get("activity", [])[:3], indent=1))
print("cmds[0]:", json.dumps(d.get("cmds", [])[:1], indent=1))
print("events[0]:", json.dumps(d.get("events", [])[:1], indent=1))
print("queued:", d.get("queued"), "counts:", {k: len(d.get(k) or []) for k in ("sessions", "cmds", "events", "activity")})

# aiDetect matrix
for ua in ("claude-cli/1.0 (macos)", "z-ai-cli/2.1", "gemini-cli", "codex", "grok-cli",
           "cursor", "Mozilla/5.0", "python-requests/2.31"):
    st, raw = req("POST", "/api/agent/connect", {}, ua=ua)
    print("aiDetect %-28s ->" % ua, raw[:130])
    shapes.setdefault("aiDetect", {})[ua] = {"status": st, "body": raw}

json.dump(shapes, open(OUT, "w"), indent=1)
print("\nsaved", OUT)

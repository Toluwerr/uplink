#!/usr/bin/env python3
"""Daemon-sim capture: register a session against the LIVE bridge, call every
client tool as the agent, capture the rendered Lua payload for each.

Outputs payloads.json: [{tool, args, body}]
"""
import json, time, urllib.request, urllib.error, uuid, threading, os

BASE = "https://t1jnh88qpc81-d.space-z.ai"
TOKEN = "glm-96fa14df95a351a2176d890d"
SID = "gl-2753915549-cap" + uuid.uuid4().hex[:6]
OUT = "/home/z/my-project/scripts/uplink_rebuild/captured/payloads.json"

def req(method, path, body=None, timeout=40):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header("x-link-token", TOKEN)
    if data:
        r.add_header("Content-Type", "application/json")
    t0 = time.time()
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace"), round(time.time() - t0, 3)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace"), round(time.time() - t0, 3)
    except Exception as e:
        return 0, "EXC %r" % e, round(time.time() - t0, 3)

st, raw, _ = req("POST", "/api/link/hello", {
    "sid": SID, "placeId": 2753915549, "placeName": "CaptureProbe",
    "universeId": 9271746647, "publicName": "Capture Probe",
    "jobId": "cap", "player": "UplinkProbe", "userId": 1,
    "displayName": "UplinkProbe", "executor": "probe", "transport": "request"})
print("hello:", st, raw[:60])
assert st == 200

stop = threading.Event()
def beater():
    while not stop.is_set():
        req("POST", "/api/link/event", {"sid": SID, "state": {
            "place": "CaptureProbe", "team": "none", "position": "0, 0, 0",
            "health": 100, "players": 1, "tools": []}})
        stop.wait(4.0)
threading.Thread(target=beater, daemon=True).start()

def poll_cmd():
    return req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (TOKEN, SID, int(time.time() * 1000)), timeout=15)

def post_result(cid, ok=True, value={"probe": True}):
    body = {"sid": SID, "id": cid, "ok": ok}
    if ok:
        body["value"] = value
    else:
        body["error"] = "probe"
    return req("POST", "/api/link/result", body)

def capture(tool, args):
    """POST the tool in a thread, poll for the cmd, return the Lua body."""
    result = {}

    def caller():
        result["resp"] = req("POST", "/api/admin/tools", {"name": tool, "args": args}, timeout=45)

    th = threading.Thread(target=caller)
    th.start()

    body = None
    deadline = time.time() + 20
    while time.time() < deadline:
        st, raw, dt = poll_cmd()
        if st == 200 and raw and raw.strip():
            nl = raw.find("\n")
            cid = int(raw[:nl])
            body = raw[nl + 1:]
            post_result(cid)
            break
        time.sleep(0.3)
    th.join(timeout=30)
    r = result.get("resp", (0, "no response", 0))
    return body, r

# ---- capture plan ----
CAPTURES = [
    # tool, args (required only -> exercises default filling)
    ("get-client", {}),
    ("console-logs", {}),
    ("execute-lua", {"code": "-- probe"}),
    ("execute-lua", {"code": 'return "esc\\"ape\\\\back\\nline"'}),
    ("get-game", {}),
    ("get-players", {}),
    ("get-player", {"user": "builderman"}),
    ("list-nearby-players", {}),
    ("raycast-camera", {}),
    ("list-sounds", {}),
    ("list-animations", {}),
    ("find-instances", {}),
    ("find-instances", {"query": "Sword", "class": "Tool", "scope": "Workspace", "limit": 5}),
    ("get-instance", {"path": "Workspace"}),
    ("get-instance", {"path": "Workspace", "props": ["Name", "ClassName"]}),
    ("get-children", {"path": "Workspace"}),
    ("get-children", {"path": "Workspace", "depth": 2, "limit": 10}),
    ("set-properties", {"path": "Workspace", "props": {"Name": "X"}}),
    ("list-remotes", {}),
    ("fire-remote", {"remote": "ReplicatedStorage.Rem"}),
    ("fire-remote", {"remote": "ReplicatedStorage.Rem", "args": [1, "two", True, 3.5]}),
    ("invoke-remote", {"remote": "ReplicatedStorage.Fn"}),
    ("invoke-remote", {"remote": "ReplicatedStorage.Fn", "args": [{"k": "v"}, ["a"]]}),
    ("decompile-script", {"path": "ReplicatedStorage.Script"}),
    ("script-grep", {"pattern": "GameLink"}),
    ("teleport", {}),
    ("teleport", {"position": [10.5, -20.25, 30]}),
    ("teleport", {"player": "builderman", "position": [1, 2, 3]}),
    ("send-chat", {"message": "hello world"}),
    ("set-character", {}),
    ("set-character", {"walkSpeed": 32, "jumpPower": 60, "health": 100, "god": True}),
    ("anti-afk", {"enabled": True}),
    ("interact", {}),
    ("rejoin", {}),
    ("leave", {}),
]

out = []
fails = []
for tool, args in CAPTURES:
    body, (st, resp, dt) = capture(tool, args)
    okflag = body is not None and st == 200
    print("%-18s %-46s -> body %5s B | tool POST %s %s" % (
        tool, json.dumps(args)[:46], len(body) if body else -1, st, ("" if st == 200 else resp[:80])))
    if not okflag:
        fails.append((tool, args, st, resp[:200]))
        continue
    out.append({"tool": tool, "args": args, "body": body})

stop.set()
json.dump(out, open(OUT, "w"), indent=1)
print("\ncaptured:", len(out), "/", len(CAPTURES), "->", OUT)
if fails:
    print("FAILS:")
    for f in fails:
        print(" ", f)

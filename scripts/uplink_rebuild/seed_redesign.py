#!/usr/bin/env python3
"""Seed a live session + agent + varied tool activity against the LOCAL dev
server with a FIXED visitor token, keeping the daemon beating for ~3 minutes
so the redesigned dashboard can be verified in a Live state."""
import json, time, urllib.request, urllib.error, uuid, threading, sys

BASE = "http://localhost:3000"
TOKEN = "v-redesign-check-01"

def req(method, path, body=None, timeout=40, token=TOKEN, ua=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if token: r.add_header("x-link-token", token)
    if ua: r.add_header("User-Agent", ua)
    if data: r.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:
        return 0, repr(e)

SID = "gl-123974602339071-" + uuid.uuid4().hex[:6]
st, raw = req("POST", "/api/link/hello", {
    "sid": SID, "placeId": 123974602339070, "placeName": "Ugc",
    "universeId": 9271746647, "publicName": "[UP] Just a baseplate.",
    "jobId": "seed", "player": "toluwer30", "userId": 11786418997,
    "displayName": "toluwer30", "executor": "Real", "transport": "request"})
print("hello:", st, raw[:60], flush=True)
assert st == 200

stop = threading.Event()
def daemon():
    while not stop.is_set():
        req("POST", "/api/link/event", {"sid": SID, "state": {
            "place": "Ugc", "team": "none", "position": "-12.5, 8.3, 44",
            "health": 84, "players": 15, "tools": []}})
        st, raw = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (TOKEN, SID, int(time.time() * 1000)))
        if st == 200 and raw and raw.strip():
            nl = raw.find("\n")
            cid = int(raw[:nl])
            req("POST", "/api/link/result", {"sid": SID, "id": cid, "ok": True,
                                             "value": {"place": "Ugc", "seed": True}})
        stop.wait(1.0)
threading.Thread(target=daemon, daemon=True).start()

# agent connect (claude UA + model) then varied tool calls
st, raw = req("POST", "/api/agent/connect", {"model": "claude-opus-4.5"}, ua="claude-cli/1.0 (external)")
print("agent connect:", st, raw[:100], flush=True)
time.sleep(0.6)
for name, args in [("get-game", {}), ("list-sessions", {}), ("get-players", {}),
                   ("teleport", {}), ("get-place", {})]:
    st, raw = req("POST", "/api/admin/tools", {"name": name, "args": args}, timeout=45)
    print(f"tool {name}:", st, raw[:90], flush=True)
    time.sleep(0.5)
print("seeded OK; sid:", SID, flush=True)
# hold the session live for 170s so the browser check can see Live state
time.sleep(170)
stop.set()

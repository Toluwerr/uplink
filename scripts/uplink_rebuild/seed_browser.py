#!/usr/bin/env python3
"""Seed a realistic session + agent + tool activity against the LOCAL dev
server, using the BROWSER's visitor token so the dashboard shows it live."""
import json, time, urllib.request, urllib.error, uuid, threading, sys

BASE = "http://localhost:3000"
BROWSER_TOKEN = sys.argv[1] if len(sys.argv) > 1 else None
assert BROWSER_TOKEN, "pass the browser token"

def req(method, path, body=None, timeout=40, token=BROWSER_TOKEN, ua=None):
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
print("hello:", st, raw[:60])
assert st == 200

stop = threading.Event()
def daemon():
    """New daemon behavior: beat EVERY tick + poll."""
    while not stop.is_set():
        req("POST", "/api/link/event", {"sid": SID, "state": {
            "place": "Ugc", "team": "none", "position": "-12.5, 8.3, 44",
            "health": 84, "players": 15, "tools": []}})
        st, raw = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (BROWSER_TOKEN, SID, int(time.time() * 1000)))
        if st == 200 and raw and raw.strip():
            nl = raw.find("\n")
            cid = int(raw[:nl])
            req("POST", "/api/link/result", {"sid": SID, "id": cid, "ok": True,
                                             "value": {"place": "Ugc", "seed": True}})
        stop.wait(1.0)
threading.Thread(target=daemon, daemon=True).start()

# agent connect (z-ai-cli UA + model) then a tool call
st, raw = req("POST", "/api/agent/connect", {"model": "glm-4.7"}, ua="z-ai-cli/1.0")
print("agent connect:", st, raw[:100])
time.sleep(1)
st, raw = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}}, timeout=45)
print("tool get-game:", st, raw[:120])
time.sleep(2)  # let the dashboard poll pick it up
stop.set()
time.sleep(1.2)
print("seeded OK; sid:", SID)

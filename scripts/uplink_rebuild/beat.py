#!/usr/bin/env python3
"""Hello + keep one session beating for N seconds (default 150) for UI checks."""
import json, time, urllib.request, urllib.error, uuid, threading, sys

BASE = "http://localhost:3000"
TOKEN = "v-redesign-check-01"
DURATION = float(sys.argv[1]) if len(sys.argv) > 1 else 150

def req(method, path, body=None, timeout=15, token=TOKEN, ua=None):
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
assert st == 200, (st, raw)
print("hello ok", SID, flush=True)

# agent presence refresh: connect again (keeps agent alive without new activity rows)
req("POST", "/api/agent/connect", {"model": "claude-opus-4.5"}, ua="claude-cli/1.0 (external)")

end = time.time() + DURATION
def beat():
    while time.time() < end:
        req("POST", "/api/link/event", {"sid": SID, "state": {
            "place": "Ugc", "team": "none", "position": "-12.5, 8.3, 44",
            "health": 84, "players": 15, "tools": []}})
        st, raw = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (TOKEN, SID, int(time.time() * 1000)))
        if st == 200 and raw and raw.strip():
            nl = raw.find("\n")
            cid = int(raw[:nl])
            req("POST", "/api/link/result", {"sid": SID, "id": cid, "ok": True,
                                             "value": {"place": "Ugc", "seed": True}})
        time.sleep(1.0)
threading.Thread(target=beat, daemon=True).start()
time.sleep(DURATION)

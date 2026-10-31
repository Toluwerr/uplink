#!/usr/bin/env python3
"""Capture the 504 timeout body: enqueue while online, never poll, wait 25s."""
import json, time, urllib.request, urllib.error, uuid, threading

BASE = "https://t1jnh88qpc81-d.space-z.ai"
TOKEN = "glm-96fa14df95a351a2176d890d"

def req(method, path, body=None, timeout=60):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header("x-link-token", TOKEN)
    if data:
        r.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:
        return 0, repr(e)

sid = "gl-2753915549-to" + uuid.uuid4().hex[:6]
st, _ = req("POST", "/api/link/hello", {
    "sid": sid, "placeId": 2753915549, "placeName": "TO", "universeId": 9271746647,
    "publicName": "TO", "jobId": "to", "player": "UplinkProbe", "userId": 1,
    "displayName": "UplinkProbe", "executor": "probe", "transport": "request"})
req("POST", "/api/link/event", {"sid": sid, "state": {"place": "TO", "health": 1}})
print("hello:", st)

res = {}
def caller():
    res["r"] = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}}, timeout=60)
th = threading.Thread(target=caller)
th.start()
th.join(timeout=50)
st, raw = res["r"]
print("tool POST (never polled): status=%s dt n/a body=%s" % (st, raw[:250]))

# also: cmd GET auth variants while session exists
st, raw = req("GET", "/api/link/cmd?t=%s&sid=%s" % (TOKEN, sid))
print("cmd GET (no cache buster):", st, repr(raw[:40]))
st, raw = req("GET", "/api/link/cmd?sid=%s" % sid)  # no token
print("cmd GET (no token):", st, repr(raw[:60]))
st, raw = req("GET", "/api/link/cmd?t=%s&sid=gl-1-none" % TOKEN)
print("cmd GET (unknown sid):", st, repr(raw[:60]))
vt = "v-" + uuid.uuid4().hex
st, raw = req("GET", "/api/link/cmd?t=%s&sid=%s" % (vt, sid))
print("cmd GET (visitor token, foreign sid):", st, repr(raw[:80]))

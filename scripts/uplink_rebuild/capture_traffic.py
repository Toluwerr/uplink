#!/usr/bin/env python3
"""Capture remote-traffic tool value shape (needs remote events in namespace)."""
import json, time, urllib.request, urllib.error, uuid

BASE = "https://t1jnh88qpc81-d.space-z.ai"
TOKEN = "glm-96fa14df95a351a2176d890d"

def req(method, path, body=None, timeout=40, token=TOKEN):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if token:
        r.add_header("x-link-token", token)
    if data:
        r.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:
        return 0, repr(e)

sid = "gl-2753915549-rt" + uuid.uuid4().hex[:6]
st, _ = req("POST", "/api/link/hello", {
    "sid": sid, "placeId": 2753915549, "placeName": "RT", "universeId": 9271746647,
    "publicName": "RT", "jobId": "rt", "player": "UplinkProbe", "userId": 1,
    "displayName": "UplinkProbe", "executor": "probe", "transport": "request"})
print("hello:", st)
now = int(time.time() * 1000)
events = []
for i in range(3):
    events.append({"t": now - i * 100, "kind": "remote", "data": {
        "remote": "ReplicatedStorage.Rem%d" % i, "method": "FireServer",
        "args": ["a", i], "src": "ReplicatedStorage.Client"}})
events.append({"t": now, "kind": "remote", "data": {
    "remote": "ReplicatedStorage.Rem0", "method": "FireServer",
    "args": ["b"], "src": "ReplicatedStorage.Client"}})
st, raw = req("POST", "/api/link/event", {"sid": sid, "events": events})
print("event:", st, raw[:80])

st, raw = req("POST", "/api/admin/tools", {"name": "remote-traffic", "args": {}})
print("\nremote-traffic {}:", st)
print(json.dumps(json.loads(raw), indent=1)[:900])

st, raw = req("POST", "/api/admin/tools", {"name": "remote-traffic",
                                          "args": {"remote": "ReplicatedStorage.Rem0", "limit": 1}})
print("\nremote-traffic filtered:", st)
print(json.dumps(json.loads(raw), indent=1)[:700])

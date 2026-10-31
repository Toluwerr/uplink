#!/usr/bin/env python3
"""Final contract probe: result value stringification + {sid}-only event heartbeat."""
import json, time, urllib.request, urllib.error, uuid, threading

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

def tool_with_value(name, result_value, label):
    sid = "gl-2753915549-vp" + uuid.uuid4().hex[:6]
    st, _ = req("POST", "/api/link/hello", {
        "sid": sid, "placeId": 2753915549, "placeName": "VProbe",
        "universeId": 9271746647, "publicName": "V Probe", "jobId": "v",
        "player": "UplinkProbe", "userId": 1, "displayName": "UplinkProbe",
        "executor": "probe", "transport": "request"})
    assert st == 200
    req("POST", "/api/link/event", {"sid": sid, "state": {"place": "V", "health": 1}})
    res = {}
    def caller():
        res["r"] = req("POST", "/api/admin/tools", {"name": name, "args": {}}, timeout=45)
    th = threading.Thread(target=caller)
    th.start()
    deadline = time.time() + 15
    while time.time() < deadline:
        st, raw = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (TOKEN, sid, int(time.time() * 1000)), timeout=15)
        if st == 200 and raw and raw.strip():
            nl = raw.find("\n")
            cid = int(raw[:nl])
            body = {"sid": sid, "id": cid, "ok": True}
            if result_value is not None:
                body["value"] = result_value
            req("POST", "/api/link/result", body)
            break
        time.sleep(0.4)
    th.join(timeout=35)
    st, raw = res.get("r", (0, "timeout"))
    print("%-14s -> status=%s body=%s" % (label, st, raw[:200]))
    return raw

tool_with_value("get-game", "plain string value", "string value")
tool_with_value("get-game", 42, "number value")
tool_with_value("get-game", None, "no value key")
tool_with_value("get-game", {"a": 1}, "object value")

# {sid}-only event heartbeat: hello -> wait past 10s -> event {sid} only -> online?
sid = "gl-2753915549-hb" + uuid.uuid4().hex[:6]
st, _ = req("POST", "/api/link/hello", {
    "sid": sid, "placeId": 2753915549, "placeName": "HB", "universeId": 9271746647,
    "publicName": "HB", "jobId": "hb", "player": "UplinkProbe", "userId": 1,
    "displayName": "UplinkProbe", "executor": "probe", "transport": "request"})
print("\nhello:", st)
time.sleep(12)
st, raw = req("GET", "/api/admin/state?t=" + TOKEN)
s = [x for x in json.loads(raw)["sessions"] if x["sid"] == sid][0]
print("after 12s silence: online=%s age=%s" % (s["online"], s["ageSec"]))
st, raw = req("POST", "/api/link/event", {"sid": sid})
print("sid-only event:", st, raw[:80])
time.sleep(0.5)
st, raw = req("GET", "/api/admin/state?t=" + TOKEN)
s = [x for x in json.loads(raw)["sessions"] if x["sid"] == sid][0]
print("after sid-only event: online=%s age=%s heartbeats=%s" % (s["online"], s["ageSec"], s["heartbeats"]))

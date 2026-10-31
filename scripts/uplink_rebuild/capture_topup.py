#!/usr/bin/env python3
"""Top-up capture: pin ARGS rendering for object values + quoted strings in arrays."""
import json, time, urllib.request, urllib.error, uuid, threading

BASE = "https://t1jnh88qpc81-d.space-z.ai"
TOKEN = "glm-96fa14df95a351a2176d890d"
SID = "gl-2753915549-cap" + uuid.uuid4().hex[:6]
OUT = "/home/z/my-project/scripts/uplink_rebuild/captured/payloads_topup.json"

def req(method, path, body=None, timeout=40):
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

st, raw = req("POST", "/api/link/hello", {
    "sid": SID, "placeId": 2753915549, "placeName": "CaptureProbe",
    "universeId": 9271746647, "publicName": "Capture Probe",
    "jobId": "cap2", "player": "UplinkProbe", "userId": 1,
    "displayName": "UplinkProbe", "executor": "probe", "transport": "request"})
print("hello:", st)
assert st == 200

stop = threading.Event()
def beater():
    while not stop.is_set():
        req("POST", "/api/link/event", {"sid": SID, "state": {"place": "Cap", "health": 100}})
        stop.wait(4.0)
threading.Thread(target=beater, daemon=True).start()

def capture(tool, args):
    res = {}
    def caller():
        res["resp"] = req("POST", "/api/admin/tools", {"name": tool, "args": args}, timeout=45)
    th = threading.Thread(target=caller)
    th.start()
    body = None
    deadline = time.time() + 20
    while time.time() < deadline:
        st, raw = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (TOKEN, SID, int(time.time() * 1000)), timeout=15)
        if st == 200 and raw and raw.strip():
            nl = raw.find("\n")
            cid = int(raw[:nl])
            body = raw[nl + 1:]
            req("POST", "/api/link/result", {"sid": SID, "id": cid, "ok": True, "value": {"probe": True}})
            break
        time.sleep(0.3)
    th.join(timeout=30)
    return body

CAPS = [
    ("set-properties", {"path": "W", "props": {"WalkSpeed": 16, "Anchored": True, "Name": "a\"b", "Transparency": 0.5}}),
    ("fire-remote", {"remote": "R", "args": ["he said \"hi\"", "tab\there", 0.25, False, None]}),
    ("teleport", {"position": []}),
    ("execute-lua", {"code": "return {\n}"}),
    ("get-player", {"user": "x\\y"}),
    ("interact", {"path": "P", "nearest": "click", "radius": 5}),
]
out = []
for tool, args in CAPS:
    body = capture(tool, args)
    if body:
        out.append({"tool": tool, "args": args, "body": body})
        print("%-16s %s" % (tool, body.split("\n")[0]))
    else:
        print("%-16s FAILED" % tool)
stop.set()
json.dump(out, open(OUT, "w"), indent=1)
print("saved", len(out))

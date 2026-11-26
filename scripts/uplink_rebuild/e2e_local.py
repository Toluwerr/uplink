#!/usr/bin/env python3
"""Uplink e2e suite (local dev server).

Covers: auth matrix, daemon protocol, tool payload byte-compat vs live captures,
THE DROP-BUG FIX regression tests, aiDetect, namespace isolation, server tools,
error matrix, assets, brief shape.

Run: python3 e2e_local.py
"""
import json, time, urllib.request, urllib.error, uuid, threading, sys, os

BASE = os.environ.get("E2E_BASE", "http://localhost:3000")
TOKEN = "glm-96fa14df95a351a2176d890d"

def _load_caps():
    p1 = "/home/z/my-project/scripts/uplink_rebuild/captured/payloads.json"
    p2 = "/home/z/my-project/scripts/uplink_rebuild/captured/payloads_topup.json"
    if os.path.exists(p1) and os.path.exists(p2):
        return json.load(open(p1)) + json.load(open(p2))
    return None

CAPS = _load_caps()

passed = failed = skipped = 0
def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print("  ok  %s" % name)
    else:
        failed += 1
        print("FAIL  %s  %s" % (name, str(detail)[:200]))

def skip(name, why=""):
    global skipped
    skipped += 1
    print("SKIP  %s  %s" % (name, why))

def req(method, path, body=None, timeout=60, token=TOKEN, ua=None, noredir=False, headers=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if token: r.add_header("x-link-token", token)
    if ua: r.add_header("User-Agent", ua)
    if data: r.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        r.add_header(k, v)
    opener = urllib.request.build_opener() if not noredir else urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(r, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace"), dict(resp.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace"), dict(e.headers)
    except Exception as e:
        return 0, repr(e), {}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def jbody(raw):
    try:
        return json.loads(raw)
    except Exception:
        return None

def hello(sid, token=TOKEN, placeId=2753915549, placeName="E2E", universeId=None, publicName=None):
    return req("POST", "/api/link/hello", {
        "sid": sid, "placeId": placeId, "placeName": placeName,
        "universeId": universeId if universeId is not None else 9271746647,
        "publicName": publicName, "jobId": "e2e", "player": "E2EProbe", "userId": 1,
        "displayName": "E2EProbe", "executor": "e2e", "transport": "request"}, token=token)

def get_state(token=TOKEN):
    st, raw, _ = req("GET", "/api/admin/state", token=token)
    return jbody(raw) if st == 200 else None

def my_session(state, sid):
    for s in state.get("sessions", []):
        if s["sid"] == sid:
            return s
    return None

class Daemon:
    """Simulates GameLink.lua: beats + cmd polls, answers with a value."""
    def __init__(self, sid, token=TOKEN, beat_every=1.0, poll_every=1.2, value={"probe": True}):
        self.sid, self.token = sid, token
        self.beat_every, self.poll_every = beat_every, poll_every
        self.value = value
        self.stop = threading.Event()
        self.polls = 0
        self.cmds = []
        self.beats = 0
        self.t = threading.Thread(target=self._run, daemon=True)

    def _run(self):
        next_beat = time.time()
        next_poll = time.time()
        while not self.stop.is_set():
            now = time.time()
            if now >= next_beat:
                req("POST", "/api/link/event", {"sid": self.sid, "state": {
                    "place": "E2E", "team": "none", "position": "1.5, 2.5, 3.5",
                    "health": 84, "players": 15, "tools": ["Sword"]}}, token=self.token)
                self.beats += 1
                next_beat = now + self.beat_every
            if now >= next_poll:
                st, raw, _ = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (
                    self.token, self.sid, int(time.time() * 1000)), timeout=15, token=self.token)
                self.polls += 1
                if st == 200 and raw and raw.strip():
                    nl = raw.find("\n")
                    cid, code = int(raw[:nl]), raw[nl + 1:]
                    self.cmds.append((cid, code))
                    body = {"sid": self.sid, "id": cid, "ok": True, "value": self.value}
                    req("POST", "/api/link/result", body, token=self.token)
                    # the daemon refreshes presence again with the result POST
                next_poll = now + self.poll_every
            self.stop.wait(0.1)

    def __enter__(self):
        self.t.start()
        return self

    def __exit__(self, *a):
        self.stop.set()
        self.t.join(timeout=5)

print("=" * 72)
print("Uplink e2e against", BASE)

# ---------- 1. auth matrix ----------
print("\n[1] auth matrix")
for method, path in [("POST", "/api/link/hello"), ("POST", "/api/link/event"),
                     ("POST", "/api/link/result"), ("POST", "/api/agent/connect"),
                     ("GET", "/api/admin/state"), ("GET", "/api/admin/tools"),
                     ("POST", "/api/admin/tools"), ("GET", "/api/link/brief")]:
    st, raw, _ = req(method, path, {"sid": "x"} if method == "POST" else None, token=None)
    check("%s %s no token -> 401" % (method, path), st == 401 and "unauthorized" in raw, raw[:60])
st, raw, _ = req("POST", "/api/link/hello", token=TOKEN)
check("hello bad body -> 400", st == 400, raw[:60])
st, raw, _ = req("POST", "/api/link/hello", {"sid": ""}, token=TOKEN)
check("hello empty sid -> 400 bad sid", st == 400 and "bad sid" in raw, raw[:60])
st, raw, _ = req("POST", "/api/admin/tools", token=TOKEN)
check("tools bad body -> 400", st == 400 and "bad body" in raw, raw[:60])
st, raw, _ = req("POST", "/api/link/event", {"sid": "gl-none-1"}, token=TOKEN)
check("event unknown sid -> 200 ok", st == 200 and raw == '{"ok":true}', raw[:60])
st, raw, _ = req("POST", "/api/link/result", {"sid": "gl-none-1", "id": 1, "ok": True}, token=TOKEN)
check("result unknown cmd -> 404", st == 404 and "unknown cmd" in raw, raw[:60])
st, raw, _ = req("GET", "/api/link/cmd", token=None)
check("cmd no token -> 200 empty", st == 200 and raw == "", repr(raw[:40]))
st, raw, _ = req("GET", "/api/link/cmd?t=%s&sid=gl-none-1" % TOKEN, token=None)
check("cmd unknown sid -> 200 empty", st == 200 and raw == "", repr(raw[:40]))

# ---------- 2. hello / session protocol ----------
print("\n[2] daemon protocol")
sid = "gl-e2e-%s" % uuid.uuid4().hex[:8]
st, raw, _ = hello(sid)
check("hello -> 200 fresh", st == 200 and jbody(raw) == {"ok": True, "fresh": True}, raw[:80])
st, raw, _ = hello(sid)
check("re-hello -> fresh false (kept startedAt)", st == 200 and jbody(raw)["fresh"] is False, raw[:80])
st, raw, _ = req("POST", "/api/link/event", {"sid": sid, "state": {
    "place": "E2E", "health": 84, "players": 15, "position": "1.5, 2.5, 3.5"}}, token=TOKEN)
check("event -> 200 ok", st == 200 and jbody(raw) == {"ok": True}, raw[:60])
s = my_session(get_state(), sid)
check("session visible + online + lastState merged",
      s and s["online"] is True and s["lastState"]["health"] == 84
      and s["lastState"]["players"] == 15 and s["mine"] is True and s["heartbeats"] >= 1, s)
check("session event logged",
      any(e["kind"] == "session" and sid in str(e.get("sid"))
          for e in get_state().get("events", [])))

# result value stringification
for label, value, want in [("string", "plain string value", "plain string value"),
                           ("number", 42, "42"),
                           ("missing", None, "null"),
                           ("object", {"a": 1}, '{"a":1}')]:
    s2 = "gl-e2e-%s" % uuid.uuid4().hex[:8]
    hello(s2)
    req("POST", "/api/link/event", {"sid": s2, "state": {"place": "E"}}, token=TOKEN)
    res = {}
    def caller():
        res["r"] = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}}, timeout=45)
    th = threading.Thread(target=caller); th.start()
    dl = time.time() + 15
    while time.time() < dl:
        st, raw, _ = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (TOKEN, s2, int(time.time() * 1000)), token=TOKEN)
        if st == 200 and raw and raw.strip():
            nl = raw.find("\n"); cid = int(raw[:nl])
            body = {"sid": s2, "id": cid, "ok": True}
            if value is not None: body["value"] = value
            req("POST", "/api/link/result", body, token=TOKEN)
            break
        time.sleep(0.3)
    th.join(timeout=40)
    st, raw = res["r"][0], res["r"][1]
    d = jbody(raw)
    check("result value %s -> %r" % (label, want),
          st == 200 and d and d.get("value") == want and "roundTripMs" in d and "id" in d, raw[:120])

# daemon runtime error shape
s2 = "gl-e2e-%s" % uuid.uuid4().hex[:8]
hello(s2)
req("POST", "/api/link/event", {"sid": s2, "state": {"place": "E"}}, token=TOKEN)
res = {}
def caller2():
    res["r"] = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}}, timeout=45)
th = threading.Thread(target=caller2); th.start()
dl = time.time() + 15
while time.time() < dl:
    st, raw, _ = req("GET", "/api/link/cmd?t=%s&sid=%s" % (TOKEN, s2), token=TOKEN)
    if st == 200 and raw and raw.strip():
        nl = raw.find("\n"); cid = int(raw[:nl])
        req("POST", "/api/link/result", {"sid": s2, "id": cid, "ok": False,
                                         "error": "attempt to index nil"}, token=TOKEN)
        break
    time.sleep(0.3)
th.join(timeout=40)
st, raw = res["r"][0], res["r"][1]
d = jbody(raw)
check("daemon error -> 200 {ok:false, error}", st == 200 and d["ok"] is False
      and d["error"] == "attempt to index nil" and "id" in d, raw[:140])

# ---------- 3. THE FIX: presence via cmd polls ----------
print("\n[3] DROP-BUG FIX regression")
sid_fix = "gl-e2e-fix-%s" % uuid.uuid4().hex[:8]
hello(sid_fix)
# poll ONLY (no beats) for 16s - the old build flipped offline at 10s and 409d
polls = {"n": 0}
t0 = time.time()
flips = []
last = None
while time.time() - t0 < 16:
    req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (TOKEN, sid_fix, int(time.time() * 1000)), token=TOKEN)
    polls["n"] += 1
    s = my_session(get_state(), sid_fix)
    on = s.get("online") if s else None
    if on != last:
        flips.append((round(time.time() - t0, 1), on))
        last = on
    time.sleep(1.2)
check("FIX: cmd polls keep the session ONLINE (no flips)",
      len(flips) == 1 and flips[0][1] is True,
      "flips=%s polls=%d" % (flips, polls["n"]))

# tool call while polls-only (the exact false-409 scenario) - poller answers
sid_fix2 = "gl-e2e-fix2-%s" % uuid.uuid4().hex[:8]
hello(sid_fix2)
with Daemon(sid_fix2, beat_every=999, poll_every=1.0) as d:  # polls only, no beats
    time.sleep(12)  # way past the old 10s online threshold
    s = my_session(get_state(), sid_fix2)
    check("FIX: polling session stays online past 10s", s and s["online"] is True, s)
    st, raw, _ = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}}, timeout=45)
    d2 = jbody(raw)
    check("FIX: tool call succeeds while polling (no false 409)",
          st == 200 and d2 and d2.get("ok") is True and d2.get("value") == '{"probe":true}',
          "status=%s raw=%s" % (st, raw[:150]))
    check("FIX: daemon answered the enqueued cmd", len(d.cmds) == 1, d.cmds)

# stale-but-recent session (no polls, no beats for 12s) -> enqueue, not 409 -> 504
sid_stale = "gl-e2e-stale-%s" % uuid.uuid4().hex[:8]
hello(sid_stale)
req("POST", "/api/link/event", {"sid": sid_stale, "state": {"place": "E"}}, token=TOKEN)
time.sleep(12)
s = my_session(get_state(), sid_stale)
check("stale session shows offline (display truthful)", s and s["online"] is False and s["ageSec"] >= 10, s)
t0 = time.time()
st, raw, _ = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}}, timeout=45)
dt = time.time() - t0
check("stale-but-recent: enqueued (not 409), 504 after ~25s",
      st == 504 and "did not answer in time" in raw and dt > 24 and dt < 28,
      "status=%s dt=%.1f %s" % (st, dt, raw[:120]))

# fresh namespace with no sessions -> immediate 409
vt = "v-" + uuid.uuid4().hex
st, raw, _ = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}}, token=vt)
check("no sessions at all -> 409 no client",
      st == 409 and "no client connected" in raw, raw[:120])

# ---------- 4. tool payload byte-compat vs live captures ----------
if CAPS is None:
    print("\n[4] tool payload byte-compat: SKIPPED (captured/payloads*.json not restored)")
    skip("byte-compat payloads", "captures not on disk; bridgeTools.ts restored unchanged from backup")
else:
    print("\n[4] tool payload byte-compat (%d captures)" % len(CAPS))
    sid_bc = "gl-e2e-bc-%s" % uuid.uuid4().hex[:8]
    hello(sid_bc)
    mismatches = []
    for cap in CAPS:
        res = {}
        def call():
            res["r"] = req("POST", "/api/admin/tools",
                           {"name": cap["tool"], "args": cap["args"]}, timeout=45)
        th = threading.Thread(target=call); th.start()
        body = None
        dl = time.time() + 20
        while time.time() < dl:
            st, raw, _ = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (TOKEN, sid_bc, int(time.time() * 1000)), token=TOKEN)
            if st == 200 and raw and raw.strip():
                nl = raw.find("\n")
                cid = int(raw[:nl])
                body = raw[nl + 1:]
                req("POST", "/api/link/result", {"sid": sid_bc, "id": cid, "ok": True,
                                                 "value": {"probe": True}}, token=TOKEN)
                break
            time.sleep(0.25)
        th.join(timeout=30)
        if body != cap["body"]:
            mismatches.append(cap["tool"])
    check("byte-compat payloads %d/%d" % (len(CAPS) - len(mismatches), len(CAPS)),
          not mismatches, "mismatched: %s" % mismatches)

# ---------- 5. aiDetect ----------
print("\n[5] aiDetect")
for ua, want in [("claude-cli/1.0 (macos)", "claude"), ("z-ai-cli/2.1", "glm"),
                 ("gemini-cli", "gemini"), ("codex", "openai"), ("grok-cli", "grok"),
                 ("cursor", "cursor"), ("Mozilla/5.0", "generic"),
                 ("python-requests/2.31", "generic")]:
    st, raw, _ = req("POST", "/api/agent/connect", {}, ua=ua)
    d = jbody(raw)
    check("UA %-24s -> %s" % (ua, want), d and d.get("ai") == want and d.get("ttlMs") == 120000, raw[:100])
st, raw, _ = req("POST", "/api/agent/connect", {"model": "claude-3.5"}, ua="python-requests/2.31")
d = jbody(raw)
check("model prefix beats generic UA", d and d.get("ai") == "claude", raw[:100])
st, raw, _ = req("POST", "/api/agent/connect", {"model": "glm-4.7"}, ua="claude-cli/1.0")
d = jbody(raw)
check("UA beats model", d and d.get("ai") == "claude" and d.get("model") == "glm-4.7", raw[:100])

# ---------- 6. namespace isolation ----------
print("\n[6] namespace isolation")
vt2 = "v-" + uuid.uuid4().hex
sid_own = "gl-e2e-own-%s" % uuid.uuid4().hex[:8]
hello(sid_own, token=vt2)
req("POST", "/api/link/event", {"sid": sid_own, "state": {"place": "MINE"}}, token=vt2)
st_vis = get_state(token=vt2)
s = my_session(st_vis, sid_own)
check("visitor sees own session, mine=true", s and s["mine"] is True, st_vis and st_vis.get("scope"))
st_own = get_state(token=TOKEN)
s = my_session(st_own, sid_own)
check("master sees visitor session too", s is not None)
if CAPS is not None:
    sid_bc = sid_bc  # from section 4
else:
    sid_bc = "gl-e2e-never-%s" % uuid.uuid4().hex[:8]
    hello(sid_bc)
sids_master = {x["sid"] for x in st_vis.get("sessions", [])}
check("visitor does NOT see master sessions", sid_bc not in sids_master and sid_fix not in sids_master)
st, raw, _ = req("GET", "/api/link/cmd?t=%s&sid=%s" % (vt2, sid_bc), token=vt2)
check("visitor cannot pull foreign cmds (empty 200)", st == 200 and raw == "", repr(raw[:60]))
# visitor tool call enqueues to ITS OWN session, not master's
st, raw, _ = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}, "sid": sid_bc}, token=vt2)
check("visitor cannot sid-target foreign session", st == 409, raw[:100])
st, raw, _ = req("POST", "/api/admin/tools", {"name": "get-game", "args": {}, "sid": sid_own}, token=TOKEN)
check("master CAN sid-target any session", st in (200, 504), raw[:100])

# ---------- 7. server tools ----------
print("\n[7] server tools")
st, raw, _ = req("POST", "/api/admin/tools", {"name": "list-sessions", "args": {}}, token=vt2)
d = jbody(raw)
ls = d and d.get("value", {}).get("sessions", [])
check("list-sessions shape", st == 200 and d.get("roundTripMs") == 0 and ls and
      set(ls[0].keys()) == {"sid", "player", "place", "executor", "online", "mine", "uptimeSec", "lastState"}
      and ls[0]["sid"] == sid_own, raw[:200])
# remote-traffic
sid_rt = "gl-e2e-rt-%s" % uuid.uuid4().hex[:8]
hello(sid_rt, token=vt2)
now = int(time.time() * 1000)
req("POST", "/api/link/event", {"sid": sid_rt, "events": [
    {"t": now - 200, "kind": "remote", "data": {"remote": "RS.A", "method": "FireServer", "args": ["x"], "src": "C"}},
    {"t": now, "kind": "remote", "data": {"remote": "RS.A", "method": "FireServer", "args": ["y"], "src": "C"}},
]}, token=vt2)
st, raw, _ = req("POST", "/api/admin/tools", {"name": "remote-traffic", "args": {}}, token=vt2)
d = jbody(raw)
v = d and d.get("value", {})
check("remote-traffic counts+calls", st == 200 and v.get("counts") == {"RS.A": 2}
      and len(v.get("calls", [])) == 2 and v["calls"][0]["t"] <= v["calls"][1]["t"], raw[:200])

# ---------- 8. error matrix + activity logging ----------
print("\n[8] error matrix")
st, raw, _ = req("POST", "/api/admin/tools", {"name": "nope"}, token=TOKEN)
check("unknown tool -> 404 + activity", st == 404 and jbody(raw) == {"error": "unknown tool nope"}, raw[:80])
st, raw, _ = req("POST", "/api/admin/tools", {"name": "get-player", "args": {}}, token=TOKEN)
check("missing arg -> 400", st == 400 and jbody(raw) == {"error": "missing required arg user"}, raw[:80])
act = get_state().get("activity", [])
check("404/400/409 logged to activity",
      any(a["label"] == "nope" and a["status"] == "error" for a in act) and
      any(a["label"] == "get-player" and a["status"] == "error" for a in act))
check("connect activities present", any(a["kind"] == "connect" for a in act))

# ---------- 9. assets ----------
print("\n[9] assets")
st, _, hdr = req("GET", "/api/assets/gamecover?placeId=2753915549&universeId=9271746647", noredir=True)
check("gamecover universeId -> 302 real icon",
      st == 302 and "/512/512/" in (hdr.get("location") or hdr.get("Location") or ""), hdr)
st, _, hdr = req("GET", "/api/assets/gamecover?placeId=123974602339070", noredir=True)
loc = hdr.get("location") or hdr.get("Location") or ""
# NOTE: this sub-place is private - Roblox returns universeId:null for it, so the
# default tile is CORRECT (live does the same); the daemon's universeId hint is
# what upgrades it, covered by the universeId test above.
check("gamecover private sub-place -> 302 (matches live: tile)",
      st == 302 and loc.startswith("https://"), hdr)
st, raw, _ = req("GET", "/api/assets/gamecover?placeId=abc", noredir=True)
check("gamecover bad placeId -> 400", st == 400 and jbody(raw) == {"error": "bad placeId"}, raw[:60])
st, raw, _ = req("GET", "/api/assets/gamecover", noredir=True)
check("gamecover no param -> 400", st == 400)
st, _, hdr = req("GET", "/api/assets/avatar?user=builderman", noredir=True)
loc = hdr.get("location") or hdr.get("Location") or ""
# Roblox CDN URL casing varies (AvatarHeadShot / AvatarHeadshot) - match either
check("avatar by name -> 302 headshot", st == 302 and "avatarheadshot" in loc.lower(), "st=%s loc=%s" % (st, loc))
st, _, hdr = req("GET", "/api/assets/avatar?user=156", noredir=True)
loc = hdr.get("location") or hdr.get("Location") or ""
check("avatar by id -> 302 headshot", st == 302 and "150/150" in loc, hdr)
st, raw, _ = req("GET", "/api/assets/avatar?user=definitelynotrealuser123456", noredir=True)
check("avatar unknown -> 404 no avatar", st == 404 and jbody(raw) == {"error": "no avatar"}, raw[:60])

# ---------- 10. brief ----------
print("\n[10] brief")
st, raw, _ = req("GET", "/api/link/brief", token=TOKEN)
d = jbody(raw)
check("brief keys", st == 200 and list(d.keys()) == [
    "ok", "generatedAt", "system", "bridge", "quickstart", "daemon", "tools", "live"], list(d.keys()) if d else raw)
check("brief quickstart 7 + tools 28 + scope owner",
      len(d["quickstart"]) == 7 and d["tools"]["count"] == 28 and d["bridge"]["scope"] == "owner")
check("brief embeds token + snippet", d["bridge"]["token"] == TOKEN
      and "GameLinkBase" in d["daemon"]["executorSnippet"] and TOKEN in d["daemon"]["executorSnippet"])
st, raw, _ = req("GET", "/api/link/brief", token=vt2)
d = jbody(raw)
check("brief visitor scope user", st == 200 and d["bridge"]["scope"] == "user" and d["bridge"]["token"] == vt2)

print("\n" + "=" * 72)
print("PASSED %d / FAILED %d / SKIPPED %d" % (passed, failed, skipped))
sys.exit(1 if failed else 0)

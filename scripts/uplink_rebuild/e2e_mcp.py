#!/usr/bin/env python3
"""Uplink MCP e2e suite (local dev server).

Covers the MCP integration requirements end to end over raw HTTP:
  1.  RFC 9728 / RFC 8414 discovery documents
  2.  401 + WWW-Authenticate on /mcp without a token
  3.  RFC 7591 dynamic client registration (valid + invalid)
  4.  authorization endpoint: param validation, consent page redirect,
      approve/deny, master-token rejection, unknown-account handling
  5.  token endpoint: PKCE success, wrong verifier, code replay, refresh
  6.  MCP protocol: initialize + version negotiation + session id,
      protocol-version header handling, ping, tools/list schema shape,
      registry sync + tool exclusions, scope filtering
  7.  tools/call: authorized diagnostics via simulated daemon, session
      selection by sid, no-client error (never fabricated), timeout on a
      silent session, invalid args, unknown tool, sid targeting a foreign
      namespace rejected
  8.  cancellation: notifications/cancelled aborts an in-flight call
  9.  isolation: two namespaces, two clients, concurrent sessions - no
      cross-visibility
  10. revocation: grant revoke kills tokens + sessions; token revocation
  11. session termination: DELETE /mcp, reuse of a dead session id
  12. dashboard: /api/admin/state exposes mcp connections/grants; connection
      test action; REST e2e suite still green separately
  13. security extras: request size limit, origin validation, rate limiting

Run: python3 e2e_mcp.py   (needs the dev server on :3000)
"""
import json, time, urllib.request, urllib.error, urllib.parse, uuid, threading, sys, os, hashlib, base64, secrets

BASE = os.environ.get("E2E_BASE", "http://localhost:3000")
TOKEN = "glm-96fa14df95a351a2176d890d"

passed = failed = skipped = 0
def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print("  ok  %s" % name)
    else:
        failed += 1
        print("FAIL  %s  %s" % (name, str(detail)[:220]))

def skip(name, why=""):
    global skipped
    skipped += 1
    print("SKIP  %s  %s" % (name, why))

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def req(method, path, body=None, timeout=70, token=None, headers=None, form=None, raw_body=None, noredir=False):
    url = path if path.startswith("http") else BASE + path
    data = None
    if raw_body is not None:
        data = raw_body if isinstance(raw_body, bytes) else raw_body.encode()
    elif form is not None:
        data = urllib.parse.urlencode(form).encode()
    elif body is not None:
        data = json.dumps(body).encode()
    r = urllib.request.Request(url, data=data, method=method)
    # both auth styles: REST bridge routes read x-link-token, /mcp reads
    # Authorization: Bearer. Sending both is harmless and keeps one helper.
    if token:
        r.add_header("Authorization", "Bearer %s" % token)
        r.add_header("x-link-token", token)
    if body is not None: r.add_header("Content-Type", "application/json")
    if form is not None: r.add_header("Content-Type", "application/x-www-form-urlencoded")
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

def jbody(raw):
    try:
        return json.loads(raw)
    except Exception:
        return None

def b64url(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")

def make_pkce():
    verifier = b64url(secrets.token_bytes(48))
    challenge = b64url(hashlib.sha256(verifier.encode("ascii")).digest())
    return verifier, challenge

def hello(sid, token=TOKEN, placeName="MCP-E2E"):
    return req("POST", "/api/link/hello", {
        "sid": sid, "placeId": 2753915549, "placeName": placeName,
        "universeId": 9271746647, "jobId": "mcp-e2e", "player": "McpProbe", "userId": 7,
        "displayName": "McpProbe", "executor": "e2e", "transport": "request"}, token=token)

def daemon_poller(sid, token=TOKEN, stop=None, value='{"mcp":true}', never_answer=False, out=None):
    """Simulate GameLink.lua cmd polling; answers tool cmds with a fixed value."""
    while not (stop and stop.is_set()):
        st, raw, _ = req("GET", "/api/link/cmd?t=%s&sid=%s&_=%d" % (token, sid, int(time.time()*1000)), timeout=15, token=token)
        if st == 200 and raw and raw.strip():
            nl = raw.find("\n")
            cid = int(raw[:nl])
            if never_answer:
                # receive but never answer (simulates a hung client)
                if out is not None: out.append((cid, raw[nl+1:]))
                stop = threading.Event(); stop.set(); return
            req("POST", "/api/link/result", {"sid": sid, "id": cid, "ok": True, "value": value}, token=token)
            if out is not None: out.append((cid, raw[nl+1:]))
        time.sleep(0.4)

class Daemon:
    def __init__(self, sid, token=TOKEN, value='{"mcp":true}', never_answer=False):
        self.sid, self.token, self.value, self.never_answer = sid, token, value, never_answer
        self.stop = threading.Event()
        self.cmds = []
        self.t = threading.Thread(target=daemon_poller, args=(sid, token, self.stop, value, never_answer, self.cmds), daemon=True)
    def __enter__(self):
        self.t.start(); return self
    def __exit__(self, *a):
        self.stop.set(); self.t.join(timeout=5)

# ---------- OAuth helpers ----------

def register_client(name="E2E MCP Client", redirect_uris=None):
    redirect_uris = redirect_uris or ["https://chatgpt.com/api/mcp/callback"]
    st, raw, _ = req("POST", "/api/mcp/register", {
        "client_name": name, "redirect_uris": redirect_uris,
        "grant_types": ["authorization_code", "refresh_token"],
        "token_endpoint_auth_method": "none"})
    return st, jbody(raw)

def authorize_and_get_code(client, account_token, approve=True, scopes=None, verifier=None, challenge=None):
    """Drive the full browser authorization flow, returns (code|None, error)."""
    verifier = verifier or make_pkce()[0]
    challenge = challenge or make_pkce()[1]
    q = urllib.parse.urlencode({
        "response_type": "code", "client_id": client["client_id"],
        "redirect_uri": client["redirect_uris"][0],
        "code_challenge": challenge, "code_challenge_method": "S256",
        "scope": " ".join(scopes) if scopes else "",
        "state": "e2e-state-123", "resource": BASE + "/mcp"})
    st, raw, hdr = req("GET", "/api/mcp/authorize?" + q, noredir=True)
    if st != 302:
        return None, "authorize GET status %s: %s" % (st, raw[:120])
    loc = hdr.get("location") or hdr.get("Location") or ""
    if "/authorize?req=" not in loc:
        return None, "expected consent redirect, got %s" % loc
    req_id = loc.split("req=")[1].split("&")[0]
    st, raw, _ = req("GET", "/api/mcp/authorize/info?req=" + req_id)
    info = jbody(raw)
    if not info or not info.get("ok"):
        return None, "info failed: %s" % raw[:120]
    st, raw, _ = req("POST", "/api/mcp/authorize/decision", {
        "req": req_id, "approve": approve, "token": account_token,
        "scopes": scopes or info["scopes"] and [s["id"] for s in info["scopes"]]})
    d = jbody(raw)
    if st != 200 or not d.get("ok"):
        return None, "decision failed: %s" % raw[:160]
    loc = d["redirect"]
    if "code=" in loc:
        return urllib.parse.parse_qs(urllib.parse.urlparse(loc).query)["code"][0], None
    return None, loc

def token_for_code(client, code, verifier, redirect_uri=None):
    st, raw, _ = req("POST", "/api/mcp/token", form={
        "grant_type": "authorization_code", "code": code,
        "client_id": client["client_id"],
        "code_verifier": verifier,
        "redirect_uri": redirect_uri or client["redirect_uris"][0]})
    return st, jbody(raw)

def full_auth(account_token, client_name="E2E MCP Client", scopes=None):
    st, client = register_client(client_name)
    assert st == 201, client
    verifier, challenge = make_pkce()
    code, err = authorize_and_get_code(client, account_token, scopes=scopes, verifier=verifier, challenge=challenge)
    assert code, err
    st, toks = token_for_code(client, code, verifier)
    assert st == 200, toks
    return client, toks

# ---------- MCP JSON-RPC helpers ----------

def mcp_call(method, params, token, session=None, msg_id=[0], extra_headers=None, timeout=70, path="/mcp"):
    msg_id[0] += 1
    msg = {"jsonrpc": "2.0", "id": msg_id[0], "method": method}
    if params is not None: msg["params"] = params
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    if session: headers["Mcp-Session-Id"] = session
    for k, v in (extra_headers or {}).items(): headers[k] = v
    st, raw, hdr = req("POST", path, msg, token=token, headers=headers, timeout=timeout)
    return st, jbody(raw), hdr, msg_id[0]

def mcp_initialize(token, proto="2025-06-18", client_info=None, extra_headers=None):
    return mcp_call("initialize", {
        "protocolVersion": proto,
        "capabilities": {},
        "clientInfo": client_info or {"name": "E2E-MCP-Client", "version": "9.9.9"},
    }, token, extra_headers=extra_headers)

def mcp_notify(notification, token, session):
    msg = {"jsonrpc": "2.0", "method": notification["method"]}
    if notification.get("params") is not None:
        msg["params"] = notification["params"]
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
               "Mcp-Session-Id": session}
    return req("POST", "/mcp", msg, token=token, headers=headers)

print("=" * 72)
print("Uplink MCP e2e against", BASE)

# ============ 1. discovery ============
print("\n[1] OAuth discovery documents")
st, raw, _ = req("GET", "/.well-known/oauth-protected-resource")
d = jbody(raw)
check("protected resource metadata", st == 200 and d and d.get("resource", "").endswith("/mcp")
      and isinstance(d.get("authorization_servers"), list) and len(d["authorization_servers"]) == 1
      and "scopes_supported" in d, raw[:160])
st, raw, _ = req("GET", "/.well-known/oauth-authorization-server")
d = jbody(raw)
check("authorization server metadata", st == 200 and d and
      d.get("authorization_endpoint", "").endswith("/api/mcp/authorize") and
      d.get("token_endpoint", "").endswith("/api/mcp/token") and
      d.get("registration_endpoint", "").endswith("/api/mcp/register") and
      d.get("revocation_endpoint", "").endswith("/api/mcp/revoke") and
      d.get("code_challenge_methods_supported") == ["S256"] and
      set(d.get("grant_types_supported", [])) == {"authorization_code", "refresh_token"}, raw[:200])

# ============ 2. /mcp requires auth ============
print("\n[2] /mcp auth gate")
st, raw, hdr = req("POST", "/mcp", {"jsonrpc": "2.0", "id": 1, "method": "initialize",
                                    "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "x", "version": "0"}}},
                   headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream"})
www = hdr.get("WWW-Authenticate") or hdr.get("www-authenticate") or ""
check("initialize without token -> 401 + WWW-Authenticate", st == 401 and "resource_metadata=" in www, "st=%s www=%s" % (st, www))
check("401 points at protected-resource metadata", "/.well-known/oauth-protected-resource" in www, www)
st, _, hdr = req("GET", "/mcp", token="mcpat_bogus")
check("bad bearer -> 401", st == 401, st)
st, _, _ = req("DELETE", "/mcp", token="mcpat_bogus", headers={"Mcp-Session-Id": "x"})
check("DELETE with bad bearer -> 401", st == 401, st)

# ============ 3. dynamic client registration ============
print("\n[3] dynamic client registration")
st, client = register_client("ChatGPT-e2e")
check("register -> 201 client_id", st == 201 and client and client.get("client_id", "").startswith("mcpcli_"), client)
check("register echoes metadata", client.get("token_endpoint_auth_method") == "none"
      and client.get("grant_types") == ["authorization_code", "refresh_token"], client)
st, d = register_client("Bad", redirect_uris=["not-a-url"])
check("register invalid redirect_uri -> 400", st == 400 and d.get("error") == "invalid_redirect_uri", d)
st, raw, _ = req("POST", "/api/mcp/register", {"client_name": "x"})
d = jbody(raw)
check("register missing redirect_uris -> 400", st == 400, d)

# ============ 4. authorization endpoint + consent ============
print("\n[4] authorization flow")
ns_a = "v-mcpa-" + uuid.uuid4().hex[:8]
v, ch = make_pkce()
q = urllib.parse.urlencode({
    "response_type": "code", "client_id": client["client_id"],
    "redirect_uri": "https://chatgpt.com/api/mcp/callback",
    "code_challenge": ch, "code_challenge_method": "S256", "state": "st1"})
st, raw, hdr = req("GET", "/api/mcp/authorize?" + q, noredir=True)
check("authorize valid -> 302 to consent page", st == 302 and "/authorize?req=" in (hdr.get("location") or hdr.get("Location") or ""), hdr)
# bad client -> redirect error to client
q2 = urllib.parse.urlencode({"response_type": "code", "client_id": "mcpcli_nope",
                             "redirect_uri": "https://chatgpt.com/api/mcp/callback",
                             "code_challenge": ch, "code_challenge_method": "S256"})
st, raw, hdr = req("GET", "/api/mcp/authorize?" + q2, noredir=True)
check("authorize unknown client -> 400 json", st == 400 and jbody(raw).get("error") == "invalid_client", raw[:100])
# plain (PKCE S256) -> error
q3 = urllib.parse.urlencode({"response_type": "code", "client_id": client["client_id"],
                             "redirect_uri": "https://chatgpt.com/api/mcp/callback",
                             "code_challenge": ch, "code_challenge_method": "plain"})
st, raw, hdr = req("GET", "/api/mcp/authorize?" + q3, noredir=True)
check("authorize plain PKCE -> error redirect", st == 302 and "error=invalid_request" in (hdr.get("location") or hdr.get("Location") or ""), hdr)
# unregistered redirect_uri -> 400
q4 = urllib.parse.urlencode({"response_type": "code", "client_id": client["client_id"],
                             "redirect_uri": "https://evil.example/cb",
                             "code_challenge": ch, "code_challenge_method": "S256"})
st, raw, _ = req("GET", "/api/mcp/authorize?" + q4, noredir=True)
check("authorize unregistered redirect_uri -> 400", st == 400, st)

# full approve flow
code, err = authorize_and_get_code(client, ns_a, verifier=v, challenge=ch)
check("approve -> code issued", code is not None and code.startswith("mcpc_"), err)
# deny flow
st, client_b = register_client("Denied-Client")
code_d, err_d = authorize_and_get_code(client_b, ns_a, approve=False)
check("deny -> error=access_denied redirect", code_d is None and "error=access_denied" in (err_d or ""), err_d)
# master token rejected
code_m, err_m = authorize_and_get_code(client, TOKEN)
check("master token cannot be linked", code_m is None and "master" in (err_m or "").lower(), err_m)
# consent info on garbage id
st, raw, _ = req("GET", "/api/mcp/authorize/info?req=mcpr_garbage")
check("authorize info garbage -> 404", st == 404, st)

# ============ 5. token endpoint ============
print("\n[5] token endpoint (PKCE)")
st, toks = token_for_code(client, code, v)
check("code exchange -> access+refresh", st == 200 and toks.get("access_token", "").startswith("mcpat_")
      and toks.get("refresh_token", "").startswith("mcprt_") and toks.get("token_type") == "Bearer"
      and toks.get("expires_in", 0) > 0 and "sessions:read" in toks.get("scope", ""), toks)
st, raw, _ = req("POST", "/api/mcp/token", form={"grant_type": "authorization_code", "code": code,
                                                 "client_id": client["client_id"], "code_verifier": v})
check("code replay -> invalid_grant", st == 400 and jbody(raw).get("error") == "invalid_grant", raw[:120])
# wrong verifier needs a fresh code
v2, ch2 = make_pkce()
code2, _ = authorize_and_get_code(client, ns_a, verifier=v2, challenge=ch2)
st, raw, _ = req("POST", "/api/mcp/token", form={"grant_type": "authorization_code", "code": code2,
                                                 "client_id": client["client_id"], "code_verifier": "wrong-verifier-wrong-verifier-wrong-verifier-wrong"})
check("wrong PKCE verifier -> invalid_grant", st == 400 and jbody(raw).get("error") == "invalid_grant", raw[:120])
st, raw, _ = req("POST", "/api/mcp/token", form={"grant_type": "refresh_token", "refresh_token": toks["refresh_token"]})
d = jbody(raw)
check("refresh grant -> new access token", st == 200 and d.get("access_token", "").startswith("mcpat_"), raw[:120])
st, raw, _ = req("POST", "/api/mcp/token", form={"grant_type": "password", "username": "x", "password": "y"})
check("unsupported grant -> 400", st == 400 and jbody(raw).get("error") == "unsupported_grant_type", raw[:120])

# ============ 6. MCP protocol ============
print("\n[6] MCP initialize / negotiation / tools/list")
st, r, hdr, _ = mcp_initialize(toks["access_token"], proto="2025-06-18")
sess_a = hdr.get("mcp-session-id") or hdr.get("Mcp-Session-Id")
check("initialize -> 200 result + session id", st == 200 and r and r.get("result", {}).get("serverInfo", {}).get("name") == "Uplink Bridge" and sess_a, "st=%s r=%s hdr=%s" % (st, r, hdr))
check("initialize echoes supported protocolVersion", r and r["result"]["protocolVersion"] == "2025-06-18", r)
check("capabilities advertise tools", r and r["result"].get("capabilities", {}).get("tools") is not None, r)

# unknown/future version -> server answers with its supported version
st, r2, hdr2, _ = mcp_initialize(toks["access_token"], proto="2099-01-01")
check("future protocolVersion -> falls back to a supported version", st == 200 and r2["result"]["protocolVersion"] in
      ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05", "2024-10-07"), r2)
sess_old = hdr2.get("mcp-session-id")
# very old version (2024-11-05) supported
st, r3, hdr3, _ = mcp_initialize(toks["access_token"], proto="2024-11-05")
check("old protocolVersion 2024-11-05 accepted", st == 200 and r3["result"]["protocolVersion"] == "2024-11-05", r3)

# initialized notification -> 202/204
st, raw, _ = mcp_notify({"method": "notifications/initialized"}, toks["access_token"], sess_a)
check("initialized notification accepted", st in (200, 202, 204), "st=%s raw=%s" % (st, raw[:80]))

# ping
st, r, _, _ = mcp_call("ping", {}, toks["access_token"], session=sess_a)
check("ping -> empty result", st == 200 and r.get("result") == {}, r)

# tools/list: 17 registry + 2 meta = 19
st, r, _, _ = mcp_call("tools/list", {}, toks["access_token"], session=sess_a)
tools = r.get("result", {}).get("tools", []) if r else []
names = [t["name"] for t in tools]
check("tools/list -> 19 tools (17 registry + 2 meta)", len(tools) == 19, "got %d: %s" % (len(tools), names))
check("excluded tools absent", not ({"execute-lua", "set-properties", "fire-remote", "invoke-remote",
      "teleport", "send-chat", "set-character", "anti-afk", "interact", "rejoin", "leave"} & set(names)), names)
check("meta tools present", "list-authorized-sessions" in names and "get-session-status" in names, names)
schema_ok = all(isinstance(t.get("inputSchema"), dict) and t["inputSchema"].get("type") == "object"
                and isinstance(t["inputSchema"].get("properties"), dict) for t in tools)
check("every tool has a JSON Schema object", schema_ok, tools[:1])
check("readOnlyHint annotation on all tools", all(t.get("annotations", {}).get("readOnlyHint") is True for t in tools), "")
gp = next((t for t in tools if t["name"] == "get-player"), None)
check("get-player schema: required user + optional sid", gp and gp["inputSchema"]["required"] == ["user"]
      and "sid" in gp["inputSchema"]["properties"], gp)
# sid param documented on registry tools
check("sid routing param documented", gp and "session" in gp["inputSchema"]["properties"]["sid"]["description"].lower(), gp)

# notifications must carry the session id
st, raw, _ = req("POST", "/mcp", {"jsonrpc": "2.0", "method": "notifications/initialized"},
                 token=toks["access_token"], headers={"Content-Type": "application/json"})
check("notification without session id -> 400", st == 400, st)
# non-initialize without session id -> 400
st, raw, _ = req("POST", "/mcp", {"jsonrpc": "2.0", "id": 9, "method": "tools/list"},
                 token=toks["access_token"], headers={"Content-Type": "application/json"})
check("tools/list without session id -> 400", st == 400, st)

# ============ 7. tools/call ============
print("\n[7] tools/call")
sid_a = "gl-mcp-a-%s" % uuid.uuid4().hex[:8]
hello(sid_a, token=ns_a)
req("POST", "/api/link/event", {"sid": sid_a, "state": {"place": "MCP"}}, token=ns_a)
with Daemon(sid_a, token=ns_a):
    time.sleep(1.2)
    # meta: list-authorized-sessions
    st, r, _, _ = mcp_call("tools/call", {"name": "list-authorized-sessions", "arguments": {}},
                           toks["access_token"], session=sess_a)
    res = (r or {}).get("result", {})
    val = res.get("structuredContent", {}).get("value", {})
    sids = [s["sid"] for s in val.get("sessions", [])]
    check("list-authorized-sessions -> own session only", st == 200 and res.get("isError") is not True
          and sids == [sid_a], res)
    # meta: get-session-status
    st, r, _, _ = mcp_call("tools/call", {"name": "get-session-status", "arguments": {"sid": sid_a}},
                           toks["access_token"], session=sess_a)
    res = (r or {}).get("result", {})
    v = res.get("structuredContent", {}).get("value", {})
    check("get-session-status -> detail", st == 200 and v.get("sid") == sid_a and v.get("player") == "McpProbe"
          and "online" in v and "uptimeSec" in v, res)
    # registry tool through the daemon
    st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": {}}, toks["access_token"], session=sess_a)
    res = (r or {}).get("result", {})
    sc = res.get("structuredContent", {})
    check("get-game via daemon -> ok value", st == 200 and sc.get("ok") is True and sc.get("value") == '{"mcp":true}'
          and sc.get("roundTripMs", 999) < 15000 and sc.get("cmdId", 0) > 0, res)
    # explicit sid targeting
    st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": {"sid": sid_a}}, toks["access_token"], session=sess_a)
    res = (r or {}).get("result", {})
    check("tools/call with explicit sid", st == 200 and res.get("structuredContent", {}).get("sid") == sid_a, res)
    # get-player with args validation
    st, r, _, _ = mcp_call("tools/call", {"name": "get-player", "arguments": {"user": "McpProbe"}},
                           toks["access_token"], session=sess_a)
    check("get-player with valid arg", st == 200 and (r.get("result") or {}).get("isError") is not True, r)
    # missing required arg -> JSON-RPC error
    st, r, _, _ = mcp_call("tools/call", {"name": "get-player", "arguments": {}}, toks["access_token"], session=sess_a)
    check("missing required arg -> -32602", st == 200 and r.get("error", {}).get("code") == -32602
          and "user" in r.get("error", {}).get("message", ""), r)
    # unknown arg -> error
    st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": {"bogus": 1}}, toks["access_token"], session=sess_a)
    check("unknown argument rejected", st == 200 and r.get("error", {}).get("code") == -32602
          and "bogus" in r.get("error", {}).get("message", ""), r)
    # wrong type -> error (the official SDK pre-validates params.arguments as a
    # record; both its -32603 validation error and our -32602 are correct)
    st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": "nope"}, toks["access_token"], session=sess_a)
    check("non-object arguments rejected", st == 200 and r.get("error", {}).get("code") in (-32602, -32603, -32600), r)
    # unknown tool -> error
    st, r, _, _ = mcp_call("tools/call", {"name": "execute-lua", "arguments": {"code": "print(1)"}}, toks["access_token"], session=sess_a)
    check("execute-lua not exposed over MCP", st == 200 and r.get("error", {}).get("code") in (-32601, -32602), r)
    st, r, _, _ = mcp_call("tools/call", {"name": "nope-tool", "arguments": {}}, toks["access_token"], session=sess_a)
    check("unknown tool -> error", st == 200 and r.get("error", {}).get("code") in (-32601, -32602), r)
    # foreign sid rejected (session in master namespace)
    sid_foreign = "gl-mcp-foreign-%s" % uuid.uuid4().hex[:8]
    hello(sid_foreign, token=TOKEN)
    st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": {"sid": sid_foreign}}, toks["access_token"], session=sess_a)
    res = (r or {}).get("result", {})
    check("sid targeting a foreign namespace -> honest error (no data)", res.get("isError") is True
          and "no game client connected" in json.dumps(res), res)

# no client connected: fresh namespace, no daemon
ns_dead = "v-mcpdead-" + uuid.uuid4().hex[:8]
client_dead, toks_dead = full_auth(ns_dead, "Dead-Namespace-Client")
st, r, hdrd, _ = mcp_initialize(toks_dead["access_token"], client_info={"name": "DeadClient", "version": "1.0"})
sess_dead = hdrd.get("mcp-session-id")
st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": {}}, toks_dead["access_token"], session=sess_dead)
res = (r or {}).get("result", {})
check("no client connected -> isError, never fabricated", res.get("isError") is True
      and "no game client connected" in res.get("content", [{}])[0].get("text", ""), res)
st, r, _, _ = mcp_call("tools/call", {"name": "list-authorized-sessions", "arguments": {}}, toks_dead["access_token"], session=sess_dead)
res = (r or {}).get("result", {})
check("dead namespace sees zero sessions", res.get("structuredContent", {}).get("value", {}).get("sessions") == [], res)

# timeout: session that receives but never answers (waits ~25s), while another call elsewhere succeeds
print("\n[8] timeout + concurrency (this block takes ~30s)")
sid_slow = "gl-mcp-slow-%s" % uuid.uuid4().hex[:8]
hello(sid_slow, token=ns_a)
req("POST", "/api/link/event", {"sid": sid_slow, "state": {"place": "SLOW"}}, token=ns_a)
with Daemon(sid_slow, token=ns_a, never_answer=True):
    other_ok = {}
    def call_other():
        st2, r2, _, _ = mcp_call("tools/call", {"name": "list-sessions", "arguments": {}}, toks["access_token"], session=sess_a)
        other_ok["r"] = (st2, (r2 or {}).get("result", {}).get("isError"))
    th = threading.Thread(target=call_other); th.start()
    t0 = time.time()
    st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": {"sid": sid_slow}}, toks["access_token"], session=sess_a, timeout=60)
    dt = time.time() - t0
    th.join(timeout=10)
    res = (r or {}).get("result", {})
    check("silent session -> timeout isError after ~25s (not fabricated)", res.get("isError") is True
          and "did not answer in time" in res.get("content", [{}])[0].get("text", "") and 24 < dt < 33,
          "dt=%.1f res=%s" % (dt, res))
    check("other calls not blocked by the slow session", other_ok.get("r", (0, None))[0] == 200
          and other_ok["r"][1] is not True, other_ok)

# ============ 9. cancellation ============
print("\n[9] cancellation")
sid_c = "gl-mcp-c-%s" % uuid.uuid4().hex[:8]
hello(sid_c, token=ns_a)
req("POST", "/api/link/event", {"sid": sid_c, "state": {"place": "C"}}, token=ns_a)
d1 = Daemon(sid_c, token=ns_a, never_answer=True)
d1.__enter__()
out = {}
def slow_call():
    out["r"] = mcp_call("tools/call", {"name": "get-game", "arguments": {}}, toks["access_token"], session=sess_a, timeout=60)
th = threading.Thread(target=slow_call); th.start()
time.sleep(2.5)
# tools/call id 555 blocks ~25s; cancel it 2s in via a parallel HTTP request
result555 = {}
def call_555():
    result555["r"] = req("POST", "/mcp", {"jsonrpc": "2.0", "id": 555, "method": "tools/call",
                                           "params": {"name": "get-game", "arguments": {}}},
                          token=toks["access_token"],
                          headers={"Content-Type": "application/json",
                                   "Accept": "application/json, text/event-stream",
                                   "Mcp-Session-Id": sess_a}, timeout=60)
th555 = threading.Thread(target=call_555); th555.start()
time.sleep(2.0)
t0 = time.time()
mcp_notify({"method": "notifications/cancelled", "params": {"requestId": 555}}, toks["access_token"], sess_a)
th555.join(timeout=30)
dt = time.time() - t0
th.join(timeout=35)
d555 = jbody(result555["r"][1]) if result555.get("r") else None
check("cancelled call returns -32800 well before the 25s timeout",
      d555 and d555.get("error", {}).get("code") == -32800 and dt < 20, "dt=%.1f d=%s" % (dt, d555))
d1.__exit__()

# ============ 10. isolation + concurrency ============
print("\n[10] namespace isolation + concurrent connections")
ns_b = "v-mcpb-" + uuid.uuid4().hex[:8]
sid_b = "gl-mcp-b-%s" % uuid.uuid4().hex[:8]
hello(sid_b, token=ns_b, placeName="B-SPACE")
client_b, toks_b = full_auth(ns_b, "Second-AI-Client")
sid_b2 = "gl-mcp-b2-%s" % uuid.uuid4().hex[:8]
hello(sid_b2, token=TOKEN, placeName="MASTER-SPACE")  # master namespace session
st, r, hdrb, _ = mcp_initialize(toks_b["access_token"], client_info={"name": "SecondAI", "version": "2.0"})
sess_b = hdrb.get("mcp-session-id")
check("second client initializes independently", st == 200 and sess_b and sess_b != sess_a, sess_b)
st, r, _, _ = mcp_call("tools/call", {"name": "list-authorized-sessions", "arguments": {}}, toks_b["access_token"], session=sess_b)
sids_b = [s["sid"] for s in (r or {}).get("result", {}).get("structuredContent", {}).get("value", {}).get("sessions", [])]
check("client B sees ONLY its namespace sessions", sids_b == [sid_b], sids_b)
st, r, _, _ = mcp_call("tools/call", {"name": "list-sessions", "arguments": {}}, toks_b["access_token"], session=sess_b)
sids_b2 = [s["sid"] for s in (r or {}).get("result", {}).get("structuredContent", {}).get("value", {}).get("sessions", [])]
check("list-sessions scoped to namespace too", sids_b2 == [sid_b], sids_b2)
# B cannot target A's session
st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": {"sid": sid_a}}, toks_b["access_token"], session=sess_b)
res = (r or {}).get("result", {})
check("client B cannot sid-target A's session", res.get("isError") is True, res)
# session A still works after all of B's activity
with Daemon(sid_a, token=ns_a):
    time.sleep(1.5)  # let the poller make sid_a the most recently seen session
    st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": {}}, toks["access_token"], session=sess_a)
    check("client A unaffected by B (no cross-talk)", st == 200 and (r or {}).get("result", {}).get("isError") is not True, r)
# token from A on session B -> forbidden
st, raw, _ = req("POST", "/mcp", {"jsonrpc": "2.0", "id": 77, "method": "tools/list"},
                 token=toks["access_token"], headers={"Content-Type": "application/json",
                                                      "Accept": "application/json, text/event-stream", "Mcp-Session-Id": sess_b})
check("A's token cannot drive B's MCP session", st == 403, st)

# ============ 11. scope enforcement ============
print("\n[11] scope enforcement")
client_s, toks_s = full_auth(ns_a, "Scoped-Client", scopes=["sessions:read"])
st, r, hdrs, _ = mcp_initialize(toks_s["access_token"])
sess_s = hdrs.get("mcp-session-id")
st, r, _, _ = mcp_call("tools/list", {}, toks_s["access_token"], session=sess_s)
names_s = [t["name"] for t in (r or {}).get("result", {}).get("tools", [])]
check("sessions:read-only grant -> 4 tools", len(names_s) == 4 and "get-game" not in names_s
      and set(names_s) == {"list-authorized-sessions", "get-session-status", "list-sessions", "remote-traffic"}, names_s)
st, r, _, _ = mcp_call("tools/call", {"name": "get-game", "arguments": {}}, toks_s["access_token"], session=sess_s)
check("diagnostics tool denied for sessions:read grant", st == 200 and r.get("error", {}).get("code") in (-32601, -32602), r)

# ============ 12. revocation ============
print("\n[12] revocation")
st, raw, _ = req("POST", "/api/mcp/admin?t=%s" % ns_a, {"action": "revoke", "grantId": "unknown"}, token=TOKEN)
check("revoke unknown grant -> 404", st == 404, raw[:80])
# find client A's grant id via state
st, raw, _ = req("GET", "/api/admin/state?t=%s" % ns_a, token=ns_a)
grants_a = [g for g in jbody(raw)["mcp"]["grants"] if g["clientName"] == "ChatGPT-e2e" and not g["revoked"]]
grant_id = grants_a[0]["id"] if grants_a else None
check("dashboard state lists the grant", grant_id is not None, jbody(raw)["mcp"]["grants"])
st, raw, _ = req("POST", "/api/mcp/admin?t=%s" % ns_a, {"action": "revoke", "grantId": grant_id}, token=ns_a)
check("revoke grant -> ok", st == 200 and jbody(raw).get("ok") is True, raw[:120])
st, raw, _ = req("POST", "/mcp", {"jsonrpc": "2.0", "id": 88, "method": "tools/list"},
                 token=toks["access_token"], headers={"Content-Type": "application/json",
                                                      "Accept": "application/json, text/event-stream", "Mcp-Session-Id": sess_a})
check("revoked token -> 401 everywhere", st == 401, st)
st, raw, _ = req("POST", "/api/mcp/token", form={"grant_type": "refresh_token", "refresh_token": toks["refresh_token"]})
check("revoked grant kills the refresh token too", st == 400 and jbody(raw).get("error") == "invalid_grant", raw[:120])
# token-level revocation (RFC 7009)
client_r, toks_r = full_auth(ns_a, "Revokable-Client")
st, raw, _ = req("POST", "/api/mcp/revoke", form={"token": toks_r["access_token"]})
check("RFC 7009 revoke access token -> 200", st == 200, st)
st, raw, _ = req("POST", "/mcp", {"jsonrpc": "2.0", "id": 89, "method": "tools/list"},
                 token=toks_r["access_token"], headers={"Content-Type": "application/json",
                                                      "Accept": "application/json, text/event-stream"})
check("revoked access token rejected", st == 401, st)
st, raw, _ = req("POST", "/api/mcp/revoke", form={"token": "mcpat_does_not_exist"})
check("revoking unknown token -> 200 (no leak)", st == 200, st)

# ============ 13. session termination + reconnect ============
print("\n[13] session termination + reconnect")
st, raw, hdrt, _ = mcp_initialize(toks_b["access_token"], client_info={"name": "Reconnector", "version": "3.0"})
sess_t = hdrt.get("mcp-session-id")
st, raw, hdrt, _ = mcp_call("tools/list", {}, toks_b["access_token"], session=sess_t)
check("session works before DELETE", st == 200, st)
st, raw, _ = req("DELETE", "/mcp", token=toks_b["access_token"], headers={"Mcp-Session-Id": sess_t})
check("DELETE session -> 2xx", st in (200, 202, 204), "st=%s raw=%s" % (st, raw[:100]))
st, raw, _ = req("POST", "/mcp", {"jsonrpc": "2.0", "id": 90, "method": "tools/list"},
                 token=toks_b["access_token"], headers={"Content-Type": "application/json",
                                                      "Accept": "application/json, text/event-stream", "Mcp-Session-Id": sess_t})
check("dead session id -> 404", st == 404, st)
st, r, hdrt2, _ = mcp_initialize(toks_b["access_token"], client_info={"name": "Reconnector", "version": "3.0"})
sess_t2 = hdrt2.get("mcp-session-id")
check("re-initialize works (reconnect)", st == 200 and sess_t2 and sess_t2 != sess_t, hdrt2)
st, raw, _ = req("DELETE", "/mcp", token=toks_b["access_token"])
check("DELETE without session id -> 400", st == 400, st)

# ============ 14. dashboard integration ============
print("\n[14] dashboard")
st, raw, _ = req("GET", "/api/admin/state?t=%s" % ns_a, token=ns_a)
d = jbody(raw)
mcp_state = d.get("mcp", {})
conns = mcp_state.get("connections", [])
check("state exposes mcp connections", isinstance(conns, list), mcp_state if not conns else "")
named = [c for c in conns if c.get("clientName") == "E2E-MCP-Client"]
check("connection shows client name from clientInfo", len(named) > 0, conns)
c0 = named[0] if named else {}
check("connection fields (version/protocol/requests)", c0.get("clientVersion") == "9.9.9"
      and c0.get("protocolVersion") and isinstance(c0.get("requests", {}).get("completed"), int), c0)
check("disconnected sessions keep state", any(c.get("state") == "disconnected" for c in conns), [c.get("state") for c in conns])
check("revoked grant visible as revoked", any(g.get("revoked") for g in mcp_state.get("grants", [])), mcp_state.get("grants"))
# connection test action
st, raw, _ = req("POST", "/api/mcp/admin?t=%s" % ns_a, {"action": "test"}, token=ns_a)
d2 = jbody(raw)
check("connection test: full loopback handshake ok", st == 200 and d2.get("ok") is True
      and d2.get("tools") == 19 and d2.get("protocolVersion"), raw[:160])
# dashboard actions are namespace-scoped (t= must be the FOREIGN token)
st, raw, _ = req("POST", "/api/mcp/admin?t=%s" % ns_b, {"action": "revoke", "grantId": grant_id}, token=ns_b)
check("dashboard revoke is namespace-scoped", st == 403, st)

# activity feed shows MCP tool calls
st, raw, _ = req("GET", "/api/admin/state?t=%s" % ns_a, token=ns_a)
acts = jbody(raw).get("activity", [])
check("MCP tool calls appear in the activity feed", any(a.get("label") == "get-game" and "mcp:" in a.get("detail", "") for a in acts),
      [a.get("label") for a in acts][-10:])

# ============ 15. security extras ============
print("\n[15] security extras")
# origin validation
st, raw, _ = req("POST", "/mcp", {"jsonrpc": "2.0", "id": 91, "method": "initialize",
                                  "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "x", "version": "0"}}},
                 token=toks_b["access_token"], headers={"Content-Type": "application/json",
                                                       "Accept": "application/json, text/event-stream", "Origin": "https://evil.example"})
check("disallowed Origin -> 403", st == 403, st)
st, raw, hdr_ok, _ = mcp_initialize(toks_b["access_token"])
check("no Origin (server-to-server) allowed", st == 200, st)
# request size limit
big = {"jsonrpc": "2.0", "id": 92, "method": "tools/list"}
big["pad"] = "x" * (300 * 1024)
st, raw, _ = req("POST", "/mcp", big, token=toks_b["access_token"],
                 headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream"})
check("oversized body -> 413", st == 413, "st=%s" % st)
# invalid JSON
st, raw, _ = req("POST", "/mcp", raw_body="{not json", token=toks_b["access_token"],
                 headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream"})
check("invalid JSON -> 400", st == 400, st)
# rate limiting on tool calls (grant A scoped client: 60/min - hammer 65)
client_rl, toks_rl = full_auth(ns_a, "RateLimit-Client")
st, r, hdrrl, _ = mcp_initialize(toks_rl["access_token"])
sess_rl = hdrrl.get("mcp-session-id")
limited = False
for i in range(65):
    st, r, _, _ = mcp_call("tools/call", {"name": "list-sessions", "arguments": {}}, toks_rl["access_token"], session=sess_rl, timeout=20)
    res = (r or {}).get("result", {})
    if res.get("isError") is True and "rate limit" in json.dumps(res):
        limited = True
        break
check("tool rate limit kicks in (60/min)", limited, "never limited after 65 calls")

print("\n" + "=" * 72)
print("PASSED %d / FAILED %d / SKIPPED %d" % (passed, failed, skipped))
sys.exit(1 if failed else 0)

#!/bin/bash
# Uplink 3 live end-to-end verification against the running dev server.
# Simulates: owner login -> dashboard -> agent (hello/observe/run/result)
#            -> Roblox client (register/poll/result) -> full command loop.
set -uo pipefail
cd /home/z/my-project
BASE=${1:-http://localhost:3000}
PW=$(grep '^UPLINK_ADMIN_PASSWORD=' .env | cut -d= -f2)
CJ=/tmp/up-e2e-cookies.txt; rm -f "$CJ"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "PASS: $1"; }
bad()  { FAIL=$((FAIL+1)); echo "FAIL: $1"; }
jget() { python3 -c "import sys,json;d=json.load(sys.stdin);print(eval(sys.argv[1]))" "$1" 2>/dev/null; }

# 1. login
R=$(curl -s -c "$CJ" -X POST "$BASE/api/auth/login" -H 'content-type: application/json' -d "{\"password\":\"$PW\"}")
[ "$(echo "$R" | jget "d.get('ok')" )" = "True" ] && ok "login" || bad "login: $R"

# 2. dashboard -> token + baseUrl
D=$(curl -s -b "$CJ" "$BASE/api/dashboard")
TOKEN=$(echo "$D" | jget "d['token']")
BASEURL=$(echo "$D" | jget "d['baseUrl']")
[ -n "$TOKEN" ] && ok "dashboard token (${TOKEN:0:12}...)" || bad "dashboard token: $D"
echo "     baseUrl reported to agents: $BASEURL"

# 3. discovery
DISC=$(curl -s "$BASE/.well-known/agent-bridge")
[ "$(echo "$DISC" | jget "d['protocol']")" = "uplink/3" ] && ok "agent-bridge discovery" || bad "discovery: $DISC"

# 4. agent connection info (GET)
CONN=$(curl -s "$BASE/api/bridge?t=$TOKEN")
[ "$(echo "$CONN" | jget "d['ok']")" = "True" ] && ok "bridge connection info" || bad "bridge conn: $CONN"

# 5. agent hello
H=$(curl -s -X POST "$BASE/api/bridge?t=$TOKEN" -H 'content-type: application/json' -d '{"action":"hello","name":"E2E Agent","version":"verify-1"}')
AGENT=$(echo "$H" | jget "d['data']['agentId']")
[ -n "$AGENT" ] && ok "agent hello (agentId ${AGENT:0:8}...)" || bad "agent hello: $H"

# 6. client register (mirrors client.lua)
CR=$(curl -s -X POST "$BASE/api/client" -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"action":"register","clientId":"e2e-client-1","epoch":"e2e-epoch-1","name":"E2E Client","info":{"username":"e2e","userId":1,"displayName":"E2E","experience":"verify","placeId":0,"jobId":"e2e","executor":"curl","runtime":"3.0.0"},"capabilities":{"evaluate":true,"cancellation":true,"watches":true,"source":false,"teleport":false}}')
[ "$(echo "$CR" | jget "d['ok']")" = "True" ] && ok "client register" || bad "client register: $CR"

# 7. agent observe -> client online
O=$(curl -s -X POST "$BASE/api/bridge?t=$TOKEN" -H 'content-type: application/json' -d "{\"action\":\"observe\",\"agentId\":\"$AGENT\",\"waitMs\":1500}")
STATE=$(echo "$O" | jget "d['data']['state']")
[ "$STATE" = "connected" ] && ok "agent observe -> client connected" || bad "observe state=$STATE: $O"

# 8. agent run (no wait) -> queued
RUN=$(curl -s -X POST "$BASE/api/bridge?t=$TOKEN" -H 'content-type: application/json' -d "{\"action\":\"run\",\"agentId\":\"$AGENT\",\"label\":\"e2e-check\",\"code\":\"return 6*7\"}")
RID=$(echo "$RUN" | jget "d['data']['id']")
[ -n "$RID" ] && ok "agent run queued (id $RID)" || bad "run: $RUN"

# 9. client poll -> receives the job
P=$(curl -s -X POST "$BASE/api/client" -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"action":"poll","clientId":"e2e-client-1","epoch":"e2e-epoch-1","context":{},"events":[],"capacity":2}')
JID=$(echo "$P" | jget "d['data']['requests'][0]['id']")
LEASE=$(echo "$P" | jget "d['data']['requests'][0]['lease']")
CODE=$(echo "$P" | jget "d['data']['requests'][0]['code']")
[ "$JID" = "$RID" ] && ok "client poll got job (code: $CODE)" || bad "poll: $P"

# 10. client result (simulated Luau evaluation)
RS=$(curl -s -X POST "$BASE/api/client" -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d "{\"action\":\"result\",\"clientId\":\"e2e-client-1\",\"epoch\":\"e2e-epoch-1\",\"id\":\"$JID\",\"lease\":\"$LEASE\",\"ok\":true,\"result\":42,\"state\":\"done\"}")
[ "$(echo "$RS" | jget "d['ok']")" = "True" ] && ok "client result posted" || bad "result: $RS"

# 11. agent result -> 42
RES=$(curl -s -X POST "$BASE/api/bridge?t=$TOKEN" -H 'content-type: application/json' -d "{\"action\":\"result\",\"agentId\":\"$AGENT\",\"id\":\"$RID\",\"waitMs\":3000}")
GOT=$(echo "$RES" | jget "d['data']['result']")
[ "$GOT" = "42" ] && ok "FULL LOOP: agent run -> client execute -> result 42" || bad "agent result=$GOT: $RES"

# 12. SSE dashboard stream
SSE=$(curl -s -N --max-time 4 -b "$CJ" "$BASE/api/dashboard/stream" | head -c 300)
[[ "$SSE" == data:* ]] && ok "dashboard SSE stream" || bad "SSE: $SSE"

# 13. client.lua served
CL=$(curl -s -o /tmp/client-lua-check -w '%{http_code} %{size_download}' "$BASE/client.lua")
[[ "$CL" == 200* ]] && ok "client.lua served ($(echo "$CL" | cut -d' ' -f2) bytes)" || bad "client.lua: $CL"
grep -q '/api/client' /tmp/client-lua-check && ok "client.lua targets new /api/client transport" || bad "client.lua transport"

# 14. idempotent retry check
RT=$(curl -s -X POST "$BASE/api/bridge?t=$TOKEN" -H 'content-type: application/json' -d "{\"action\":\"run\",\"agentId\":\"$AGENT\",\"label\":\"e2e-check\",\"code\":\"return 6*7\",\"idempotencyKey\":\"e2e-key-1\"}")
RT2=$(curl -s -X POST "$BASE/api/bridge?t=$TOKEN" -H 'content-type: application/json' -d "{\"action\":\"run\",\"agentId\":\"$AGENT\",\"label\":\"e2e-check\",\"code\":\"return 6*7\",\"idempotencyKey\":\"e2e-key-1\"}")
[ "$(echo "$RT2" | jget "d['data'].get('replayed')")" = "True" ] && ok "idempotent replay" || bad "idempotency: $RT2"

# 15. unauthorized access rejected
U=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/bridge?t=bogus-token")
[ "$U" != "200" ] && ok "bogus token rejected ($U)" || bad "bogus token accepted!"

echo "=============================="
echo "RESULT: $PASS passed, $FAIL failed"
exit $FAIL

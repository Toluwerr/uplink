import assert from "node:assert/strict";
const base = process.env.UPLINK_TEST_URL || "http://127.0.0.1:4173";
const report = [];
process.env.UPLINK_ADMIN_PASSWORD = 'test-only-' + crypto.randomUUID();
process.env.UPLINK_DB_PATH = ':memory:';
const {build} = await import('esbuild');
const bundled = await build({stdin:{contents:'export * from "./app/api/[...path]/route.ts"; export {createSession} from "./lib/auth.ts";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm'});
const handler = await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const request = (url,options={}) => handler[options.method||'GET'](new Request(url,options));
async function call(path, body, headers = {}, expected = 200) {
  const res = await request(base + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...headers,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = res.headers.get("content-type")?.includes("application/json")
    ? JSON.parse(text)
    : text;
  assert.equal(
    res.status,
    expected,
    `${path}: expected ${expected}, got ${res.status}: ${text.slice(0, 200)}`,
  );
  return data;
}
await call('bootstrap',null,{'oai-authenticated-user-id':'forged-owner'},401);
await call('auth/login',{password:'wrong'}, {},401);
const login=await request(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:process.env.UPLINK_ADMIN_PASSWORD})});
assert.equal(login.status,200);assert.ok(login.headers.get('set-cookie').includes('HttpOnly'));
await call('health',null,{});
report.push('Dashboard login, secure session cookie, spoofed-header rejection, and public health check');
const owner = "test-" + crypto.randomUUID();
const a = await call("bootstrap", null, { cookie: "uplink_session="+handler.createSession(owner) });
const b = await call("bootstrap", null, {
  cookie: "uplink_session="+handler.createSession(owner + "-other"),
});
const ha = { "x-link-token": a.token };
const hb = { "x-link-token": b.token };
assert.notEqual(a.token, b.token);
await call("admin/state", null, { "x-link-token": "invalid" }, 401);
report.push("Workspace tokens are distinct; invalid tokens rejected");
const catalog = await call("admin/tools", null, ha);
assert.equal(catalog.tools.length, 28);
assert.equal(new Set(catalog.tools.map((t) => t.name)).size, 28);
report.push("All 28 tools discovered");
await call(
  "link/hello",
  {
    sid: "alpha",
    player: "QA alpha",
    placeId: 123,
    publicName: "Isolated test client",
  },
  ha,
);
await call(
  "link/hello",
  {
    sid: "beta",
    player: "QA beta",
    placeId: 123,
    publicName: "Isolated test client",
  },
  ha,
);
assert.equal(
  (await call("admin/state", null, ha)).sessions.filter((s) => s.online).length,
  2,
);
assert.equal((await call("admin/state", null, hb)).sessions.length, 0);
await call("admin/tools", { name: "get-client", wait: false }, ha, 409);
await call(
  "admin/tools",
  { name: "get-player", args: {}, sid: "alpha", wait: false },
  ha,
  400,
);
report.push(
  "Client registration, workspace isolation, explicit selection, and argument validation",
);
const queued = await call(
  "admin/tools",
  {
    name: "execute-lua",
    args: { code: "return 42" },
    sid: "alpha",
    wait: false,
  },
  ha,
  202,
);
assert.equal(await call("link/cmd?sid=beta", null, ha), "0\n");
const command = await call("link/cmd?sid=alpha", null, ha);
assert.equal(command, queued.id + "\nreturn 42");
assert.equal(await call("link/cmd?sid=alpha", null, ha), "0\n");
await call(
  "link/result",
  { sid: "beta", id: queued.id, ok: true, value: 43 },
  ha,
  409,
);
await call(
  "link/result",
  { sid: "alpha", id: queued.id, ok: true, value: 42 },
  hb,
  409,
);
await call(
  "link/result",
  { sid: "alpha", id: queued.id, ok: true, value: 42 },
  ha,
);
const result = await call("commands/" + queued.id, null, ha);
assert.equal(result.status, "success");
assert.equal(result.result.value, 42);
await call("commands/" + queued.id, null, hb, 404);
report.push(
  "Commands reach only the selected client, once; results are scoped and persisted",
);
const cancelled = await call(
  "admin/tools",
  { name: "get-client", sid: "alpha", wait: false },
  ha,
  202,
);
await call("commands/" + cancelled.id, { action: "cancel" }, ha);
assert.equal(await call("link/cmd?sid=alpha", null, ha), "0\n");
assert.equal(
  (await call("commands/" + cancelled.id, null, ha)).status,
  "cancelled",
);
report.push("Queued command cancellation");
const waiter = call(
  "admin/tools",
  { name: "execute-lua", args: { code: 'return "waited"' }, sid: "alpha" },
  ha,
);
let waitId;
for (let i = 0; i < 20; i++) {
  const response = await call("link/cmd?sid=alpha", null, ha);
  if (response !== "0\n") {
    waitId = Number(response.split("\n")[0]);
    break;
  }
  await new Promise((r) => setTimeout(r, 80));
}
assert.ok(waitId);
await call(
  "link/result",
  { sid: "alpha", id: waitId, ok: true, value: "waited" },
  ha,
);
assert.equal((await waiter).value, "waited");
report.push("Blocking agent request receives its client result");
await call(
  "link/event",
  {
    sid: "alpha",
    state: { health: 100 },
    events: [
      {
        kind: "remote",
        data: { remote: "ReplicatedStorage.Test", method: "FireServer" },
      },
    ],
  },
  ha,
);
assert.equal(
  (
    await call(
      "admin/tools",
      { name: "remote-traffic", args: { remote: "Test" }, wait: false },
      ha,
    )
  ).value.length,
  1,
);
const immediate = await call(
  "admin/tools",
  { name: "list-sessions", wait: false },
  ha,
);
assert.equal(immediate.status, "success");
assert.ok(
  (await call("admin/state", null, ha)).commands.some(
    (c) => c.id === immediate.id,
  ),
);
report.push("Remote capture, filtering, and server tool history");
const agent = await call(
  "agent/connect",
  { name: "Integration test", model: "test-client" },
  ha,
);
await call("agent/heartbeat", { id: agent.id }, ha);
await call("agent/heartbeat", { id: agent.id }, hb, 404);
await call("agent/disconnect", { id: agent.id }, ha);
report.push("Agent connection, heartbeat, disconnect, and isolation");
const stream = await request(base + "/api/stream", { headers: ha });
assert.match(stream.headers.get("content-type"), /text\/event-stream/);
const reader = stream.body.getReader();
const first = await reader.read();
assert.ok(new TextDecoder().decode(first.value).startsWith("data: "));
await reader.cancel();
report.push("Live activity event stream");
await call("admin/session", { sid: "alpha", action: "unlink" }, ha);
await call("link/hello", { sid: "alpha", player: "QA alpha" }, ha, 403);
const blocked = await request(base + "/api/link/cmd?sid=alpha", {
  headers: ha,
});
assert.equal(blocked.status, 403);
assert.equal(
  (await call("admin/state", null, ha)).sessions.find((s) => s.sid === "alpha")
    .online,
  false,
);
report.push("Unlinked sessions stop and cannot silently re-register");
console.log(report.map((r, i) => `PASS ${i + 1}: ${r}`).join("\n"));
console.log(
  `${report.length} integration checks passed. No live Roblox session was used.`,
);

import assert from "node:assert/strict";
import { build } from "esbuild";
process.env.UPLINK_ADMIN_PASSWORD = "test-only-" + crypto.randomUUID();
process.env.UPLINK_DB_PATH = ":memory:";
const compiled = await build({
  stdin: {
    contents:
      'export * from "./app/api/[...path]/route.ts"; export {createSession} from "./lib/auth"; export {database} from "./lib/db";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const app = await import(
  "data:text/javascript;base64," +
    Buffer.from(compiled.outputFiles[0].text).toString("base64")
);
const base = "https://bridge.test";
let checks = 0;
async function req(path, body, headers = {}, status = 200) {
  const r = await app[body ? "POST" : "GET"](
    new Request(base + path, {
      method: body ? "POST" : "GET",
      headers: {
        ...headers,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  const j = await r.json();
  if (Array.isArray(status))
    assert.ok(status.includes(r.status), JSON.stringify(j));
  else assert.equal(r.status, status, JSON.stringify(j));
  return j;
}
const a = await req("/api/dashboard", null, {
  cookie: "uplink_session=" + app.createSession("alice"),
});
const b = await req("/api/dashboard", null, {
  cookie: "uplink_session=" + app.createSession("bob"),
});
const ha = { authorization: "Bearer " + a.token };
const hb = { authorization: "Bearer " + b.token };
await req(
  "/api/dashboard",
  null,
  { "oai-authenticated-user-id": "alice" },
  401,
);
await req("/api/bridge", null, { authorization: "Bearer wrong" }, 401);
await req("/api/health");
await req("/api/admin/tools", null, ha, 404);
checks++;
const brief = await req("/api/bridge?t=" + a.token);
assert.equal(brief.reference.protocol, "uplink/3");
assert.equal(brief.reference.actions.run.body.action, "run");
assert.ok(!("tools" in brief));
checks++;
const hello = await req(
  "/api/bridge",
  { action: "hello", name: "Test agent", requestId: "hello-correlation" },
  ha,
);
assert.equal(hello.requestId, "hello-correlation");
const agentId = hello.data.agentId;
assert.equal(
  (await req("/api/bridge", { action: "observe", agentId }, ha)).data.state,
  "waiting",
);
checks++;
const reg = (id, epoch = "epoch-1", headers = ha) =>
  req(
    "/api/client",
    {
      action: "register",
      clientId: id,
      epoch,
      name: id,
      info: { username: id, experience: "Test" },
      capabilities: { evaluate: true, watches: true },
    },
    headers,
  );
const poll = (id, options = {}) =>
  req(
    "/api/client",
    {
      action: "poll",
      clientId: id,
      epoch: "epoch-1",
      capacity: 2,
      context: { player: { name: id } },
      ...options,
    },
    ha,
  );
await reg("alpha");
await req(
  "/api/client",
  {
    action: "register",
    clientId: "alpha",
    epoch: "other",
    name: "foreign",
    info: {},
    capabilities: {},
  },
  hb,
  404,
);
const job = (
  await req(
    "/api/bridge",
    {
      action: "run",
      agentId,
      code: "return 42",
      idempotencyKey: "first",
      requestId: "run-correlation",
    },
    ha,
  )
).data;
const duplicate = (
  await req(
    "/api/bridge",
    { action: "run", agentId, code: "return 42", idempotencyKey: "first" },
    ha,
  )
).data;
assert.equal(duplicate.id, job.id);
assert.equal(duplicate.replayed, true);
await req(
  "/api/bridge",
  { action: "run", code: "return 43", idempotencyKey: "first" },
  ha,
  400,
);
checks++;
await reg("beta");
const ambiguous = await req(
  "/api/bridge",
  { action: "run", code: "return true" },
  ha,
  409,
);
assert.equal(ambiguous.error.code, "SELECT_CLIENT");
assert.equal(ambiguous.clients.length, 2);
checks++;
const delivered = (await poll("alpha")).data.requests;
assert.equal(delivered.length, 1);
assert.equal(delivered[0].id, job.id);
assert.equal((await poll("alpha")).data.requests.length, 0);
assert.equal((await poll("beta")).data.requests.length, 0);
checks++;
const resultBody = {
  action: "result",
  clientId: "alpha",
  epoch: "epoch-1",
  id: job.id,
  lease: delivered[0].lease,
  ok: true,
  result: { values: [42], output: [] },
};
await req("/api/client", { ...resultBody, lease: "wrong" }, ha, 409);
await req("/api/client", resultBody, hb, 404);
await req("/api/client", resultBody, ha);
assert.equal((await req("/api/client", resultBody, ha)).data.duplicate, true);
const result = (await req("/api/bridge", { action: "result", id: job.id }, ha))
  .data;
assert.equal(result.state, "completed");
assert.equal(result.result.values[0], 42);
await req("/api/bridge", { action: "result", id: job.id }, hb, 404);
checks++;
const queued = (
  await req(
    "/api/bridge",
    { action: "run", clientId: "alpha", code: "return 1" },
    ha,
  )
).data;
assert.equal(
  (await req("/api/bridge", { action: "cancel", id: queued.id }, ha)).data
    .state,
  "cancelled",
);
assert.equal((await poll("alpha")).data.requests.length, 0);
checks++;
const batch = (
  await req(
    "/api/bridge",
    {
      action: "batch",
      clientId: "alpha",
      requests: [{ code: "return 1" }, { code: 4 }, { code: "return 2" }],
    },
    ha,
  )
).data.results;
assert.deepEqual(
  batch.map((x) => x.ok),
  [true, false, true],
);
const two = (await poll("alpha")).data.requests;
assert.equal(two.length, 2);
assert.equal((await poll("alpha", { capacity: 0 })).data.requests.length, 0);
checks++;
await req("/api/bridge", { action: "cancel", id: two[0].id }, ha);
const cancelling = (await poll("alpha", { capacity: 0 })).data.cancel;
assert.ok(cancelling.includes(two[0].id));
await req(
  "/api/client",
  {
    action: "result",
    clientId: "alpha",
    epoch: "epoch-1",
    id: two[0].id,
    lease: two[0].lease,
    state: "cancelled",
    ok: false,
    result: { error: "Cancelled" },
  },
  ha,
);
assert.equal(
  (await req("/api/bridge", { action: "result", id: two[0].id }, ha)).data
    .state,
  "cancelled",
);
checks++;
await reg("alpha", "epoch-2");
assert.equal(
  (await req("/api/bridge", { action: "result", id: two[1].id }, ha)).data
    .state,
  "cancelled",
);
await req(
  "/api/client",
  { action: "poll", clientId: "alpha", epoch: "epoch-1" },
  ha,
  409,
);
checks++;
await req(
  "/api/client",
  {
    action: "poll",
    clientId: "alpha",
    epoch: "epoch-2",
    capacity: 0,
    context: { health: 100 },
    events: [{ kind: "watch", data: { property: "Health", value: 100 } }],
  },
  ha,
);
const observation = (
  await req(
    "/api/bridge",
    { action: "observe", clientId: "alpha", agentId },
    ha,
  )
).data;
assert.equal(observation.clients[0].context.health, 100);
assert.ok(observation.events.some((e) => e.kind === "watch"));
assert.equal(
  (await req("/api/bridge", { action: "observe" }, hb)).data.clients.length,
  0,
);
checks++;
const pending = (
  await req(
    "/api/bridge",
    {
      action: "run",
      clientId: "beta",
      code: "return 123",
      idempotencyKey: "resume-key",
      waitMs: 1,
    },
    ha,
  )
).data;
assert.equal(pending.pending, true);
assert.equal(pending.next.action, "result");
checks++;
const owner = { cookie: "uplink_session=" + app.createSession("alice") };
await req(
  "/api/dashboard/action",
  { action: "revoke", clientId: "beta" },
  owner,
);
await req(
  "/api/client",
  {
    action: "register",
    clientId: "beta",
    epoch: "new",
    name: "beta",
    info: {},
    capabilities: {},
  },
  ha,
  403,
);
const isolated = await req("/api/dashboard", null, {
  cookie: "uplink_session=" + app.createSession("bob"),
});
assert.equal(isolated.clients.length, 0);
checks++;
await req("/api/bridge", { action: "goodbye", agentId }, ha);
const after = await req("/api/dashboard", null, owner);
assert.equal(after.agents.find((x) => x.id === agentId).online, false);
checks++;
const retriedAfterOffline = (
  await req(
    "/api/bridge",
    { action: "run", code: "return 42", idempotencyKey: "first" },
    ha,
  )
).data;
assert.equal(retriedAfterOffline.id, job.id);
assert.equal(retriedAfterOffline.state, "completed");
checks++;
const leaseMissing = await req(
  "/api/client",
  {
    action: "result",
    clientId: "alpha",
    epoch: "epoch-2",
    id: job.id,
    ok: true,
  },
  ha,
  400,
);
assert.equal(leaseMissing.error.code, "INVALID_ARGUMENT");
checks++;
await reg("capacity-client");
const capacityJobs = await Promise.all(
  Array.from({ length: 20 }, (_, i) =>
    req(
      "/api/bridge",
      { action: "run", clientId: "capacity-client", code: "return " + i },
      ha,
      [200, 429],
    ),
  ),
);
assert.equal(capacityJobs.filter((j) => j.ok).length, 16);
assert.equal((await poll("capacity-client")).data.requests.length, 2);
assert.equal((await poll("capacity-client")).data.requests.length, 0);
checks++;
await req(
  "/api/client",
  { action: "disconnect", clientId: "capacity-client", epoch: "epoch-1" },
  ha,
);
assert.equal(
  (
    await req(
      "/api/bridge",
      { action: "result", id: capacityJobs.find((j) => j.ok).data.id },
      ha,
    )
  ).data.state,
  "cancelled",
);
checks++;
const stream = await app.GET(
  new Request(base + "/api/dashboard/stream", { headers: owner }),
);
assert.match(stream.headers.get("content-type"), /text\/event-stream/);
const reader = stream.body.getReader();
const chunk = await reader.read();
assert.match(new TextDecoder().decode(chunk.value), /^data: /);
await reader.cancel();
checks++;
const bad = await req("/api/bridge", { action: "not-real" }, ha, 400);
assert.equal(bad.error.code, "UNKNOWN_ACTION");
assert.equal(bad.next.action, "hello");
checks++;
console.log(
  `PASS: ${checks} protocol integration groups, including authentication, discovery, removal of the old catalog, correlation, idempotency, explicit client selection, atomic delivery, result leases, cancellation, batch partial failures, restart epochs, context/watch events, isolation, pending recovery, presence, and streaming.`,
);

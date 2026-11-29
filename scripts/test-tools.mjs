Error.stackTraceLimit = 0;
import assert from "node:assert/strict";
import { build } from "esbuild";
process.env.UPLINK_ADMIN_PASSWORD = "test-only-" + crypto.randomUUID();
process.env.UPLINK_DB_PATH = ":memory:";
const bundle = await build({
  stdin: {
    contents:
      'export * from "./app/api/[...path]/route.ts"; export {createSession} from "./lib/auth"; export {database} from "./lib/db"; export {executorTools,toolDescriptor} from "./lib/executor/catalog";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const app = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
let groups = 0;
async function request(path, body, token, status = 200) {
  const response = await app[body ? "POST" : "GET"](
    new Request("https://tools.test" + path, {
      method: body ? "POST" : "GET",
      headers: token
        ? { authorization: "Bearer " + token }
        : { cookie: "uplink_session=" + app.createSession("alice") },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  const value = await response.json();
  assert.equal(response.status, status, JSON.stringify(value));
  return value.data ?? value;
}
const owner = await request("/api/dashboard");
const foreignResponse = await app.GET(
  new Request("https://tools.test/api/dashboard", {
    headers: { cookie: "uplink_session=" + app.createSession("bob") },
  }),
);
const foreign = await foreignResponse.json();
const token = owner.token;
const agent = (
  await request("/api/bridge", { action: "hello", name: "First" }, token)
).agentId;
const second = (
  await request("/api/bridge", { action: "hello", name: "Second" }, token)
).agentId;
const submit = (name, args = {}, extra = {}) =>
  request(
    "/api/bridge",
    { action: "tool", agentId: agent, name, arguments: args, ...extra },
    token,
  );
const result = (id) =>
  request("/api/bridge", { action: "result", id, waitMs: 1000 }, token);
const finish = async (call, auth = token) => {
  while (call.pending)
    call = await request(
      "/api/bridge",
      { action: "result", id: call.id, waitMs: 1000 },
      auth,
    );
  return call;
};
const cat = await request(
  "/api/bridge",
  { action: "tools", limit: 100 },
  token,
);
assert.equal(cat.total, 289);
assert.equal(cat.categories.length, 22);
assert.equal(cat.tools.length, 100);
const all = [];
let cursor = 0;
do {
  const page = await request(
    "/api/bridge",
    { action: "tools", cursor, limit: 100, schemas: true },
    token,
  );
  all.push(...page.tools);
  cursor = page.nextCursor;
} while (cursor !== null);
assert.equal(new Set(all.map((t) => t.name)).size, 289);
for (const tool of all) {
  assert.equal(tool.inputSchema.type, "object");
  assert.ok(tool.description.length > 25);
}
assert.equal(
  all.filter((t) => t.availability.state === "native-host-required").length,
  2,
);
const schema = await request(
  "/api/bridge",
  { action: "tools", name: "get-players" },
  token,
);
assert.equal(schema.name, "get-players");
await request("/api/bridge", { action: "tools", cursor: "bad" }, token, 400);
await submit("fake-tool", {}, {}).then(
  () => assert.fail(),
  () => {},
);
await request(
  "/api/bridge",
  { action: "tool", agentId: agent, name: "read-file", arguments: {} },
  token,
  400,
);
groups++;
async function register(id, toolRuntime = true) {
  return request(
    "/api/client",
    {
      action: "register",
      clientId: id,
      epoch: "epoch",
      name: id,
      info: { username: id, userId: id === "alpha" ? 1 : 2 },
      capabilities: { evaluate: true, toolRuntime },
    },
    token,
  );
}
await register("old", false);
await request(
  "/api/bridge",
  {
    action: "tool",
    agentId: agent,
    clientId: "old",
    name: "get-players",
    arguments: {},
  },
  token,
  409,
);
await register("alpha");
await register("beta");
await request(
  "/api/bridge",
  { action: "tool", agentId: agent, name: "get-players", arguments: {} },
  token,
  409,
);
const select = await finish(
  await submit("select-client", { clientId: "alpha" }),
);
assert.equal(select.state, "completed");
await finish(
  await submit("select-client", { clientId: "beta" }, { agentId: second }),
);
const firstActive = await finish(await submit("get-active-client"));
const secondActive = await finish(
  await submit("get-active-client", {}, { agentId: second }),
);
assert.notDeepEqual(firstActive.result.data, secondActive.result.data);
groups++;
let stop = false,
  delivered = [],
  failures = [],
  handler = (job) => ({ client: job.clientId, code: job.code.length });
async function poll(id, capacity = 2, nestedCapacity = 2) {
  return request(
    "/api/client",
    { action: "poll", clientId: id, epoch: "epoch", capacity, nestedCapacity },
    token,
  );
}
async function deliver(id, job, value, ok = true) {
  return request(
    "/api/client",
    {
      action: "result",
      clientId: id,
      epoch: "epoch",
      id: job.id,
      lease: job.lease,
      ok,
      result: ok
        ? { values: [value], output: [], durationMs: 1 }
        : { error: value },
    },
    token,
  );
}
const clientLoop = (async () => {
  while (!stop) {
    for (const id of ["alpha", "beta"]) {
      const value = await poll(id);
      for (const job of value.requests) {
        job.clientId = id;
        delivered.push(job);
        Promise.resolve()
          .then(() => handler(job))
          .then((value) => deliver(id, job, value))
          .catch((error) => failures.push(error));
      }
    }
    await new Promise((r) => setTimeout(r, 10));
  }
})();
try {
  handler = (job) => ({ client: job.clientId, count: 2 });
  const call = await submit(
    "get-players",
    {},
    { idempotencyKey: "get-players-once" },
  );
  const repeated = await submit(
    "get-players",
    {},
    { idempotencyKey: "get-players-once" },
  );
  assert.equal(repeated.id, call.id);
  const done = await finish(call);
  assert.equal(done.state, "completed");
  assert.equal(done.result.data.client, "alpha");
  assert.equal(
    delivered.filter((j) => j.idempotencyKey === "get-players-once").length,
    0,
  );
  const same = await submit(
    "get-players",
    {},
    { idempotencyKey: "get-players-once" },
  );
  assert.equal(same.replayed, true);
  assert.equal(same.id, call.id);
  await request(
    "/api/bridge",
    {
      action: "tool",
      agentId: agent,
      name: "get-players",
      arguments: { limit: 2 },
      idempotencyKey: "get-players-once",
      clientId: "beta",
    },
    token,
    400,
  );
  await request(
    "/api/bridge",
    { action: "result", id: call.id },
    foreign.token,
    404,
  );
  const other = await finish(
    await submit("get-players", {}, { agentId: second }),
  );
  assert.equal(other.result.data.client, "beta");
  groups++;
  handler = () => ({ error: "readfile is unavailable" });
  const missing = await finish(
    await submit("read-file", { path: "example.txt" }),
  );
  assert.equal(missing.state, "failed");
  assert.equal(missing.result.isError, true);
  const unavailable = await finish(await submit("list-roblox-windows"));
  assert.equal(unavailable.state, "failed");
  assert.equal(unavailable.result.data.error.code, "NATIVE_HOST_REQUIRED");
  groups++;
  handler = () => new Promise(() => {});
  const pending = await submit("get-players");
  await new Promise((r) => setTimeout(r, 40));
  const cancelled = await request(
    "/api/bridge",
    { action: "cancel", id: pending.id },
    token,
  );
  assert.equal(cancelled.state, "cancelled");
  const rootChildren = await app.database
    .prepare(
      "SELECT r.* FROM bridge_requests r JOIN bridge_eval_options o ON o.request_id=r.id WHERE o.tool_id=?",
    )
    .bind(pending.id)
    .all();
  assert.ok(rootChildren.results.length);
  assert.ok(
    rootChildren.results.every((r) =>
      ["cancelled", "cancel_requested"].includes(r.state),
    ),
  );
  for (const row of rootChildren.results) {
    if (row.state === "cancel_requested")
      await request(
        "/api/client",
        {
          action: "result",
          clientId: row.client_id,
          epoch: "epoch",
          id: row.id,
          lease: row.lease,
          state: "cancelled",
          ok: false,
          result: { error: "Cancelled" },
        },
        token,
      );
  }
  groups++;
  const stale = await submit("get-players");
  await new Promise((r) => setTimeout(r, 25));
  await app.database
    .prepare("UPDATE bridge_tool_calls SET heartbeat=0 WHERE id=?")
    .bind(stale.id)
    .run();
  const interrupted = await result(stale.id);
  assert.equal(interrupted.state, "failed");
  assert.equal(interrupted.result.data.error.code, "SERVER_RESTARTED");
  groups++;
  handler = () => ({ value: "real-return" });
  await finish(
    await submit("playbook-save", { name: "sample", source: "return 1" }),
  );
  const saved = await finish(await submit("playbook-list"));
  assert.match(JSON.stringify(saved.result.data), /sample/);
  const otherAgent = (
    await request(
      "/api/bridge",
      { action: "hello", name: "Other workspace" },
      foreign.token,
    )
  ).agentId;
  const otherBooks = await finish(
    await request(
      "/api/bridge",
      {
        action: "tool",
        agentId: otherAgent,
        name: "playbook-list",
        arguments: {},
      },
      foreign.token,
    ),
    foreign.token,
  );
  assert.ok(!JSON.stringify(otherBooks).includes("sample"));
  groups++;
  handler = async (job) => {
    if (job.options?.scriptToken) {
      const args = {
        action: "tool",
        clientId: job.clientId,
        epoch: "epoch",
        parentRequest: job.id,
        lease: job.lease,
        scriptToken: job.options.scriptToken,
        name: "get-players",
        arguments: {},
        idempotencyKey: "one",
      };
      const child = await request("/api/client", args, token);
      const again = await request("/api/client", args, token);
      assert.equal(child.id, again.id);
      const nested = await finish(child);
      assert.equal(nested.state, "completed");
      await request(
        "/api/client",
        { ...args, clientId: "beta", idempotencyKey: "two" },
        token,
        403,
      );
      await request(
        "/api/client",
        {
          ...args,
          name: "script",
          arguments: { source: "return 1" },
          idempotencyKey: "three",
        },
        token,
        400,
      );
      await app.database.prepare("UPDATE bridge_script_tokens SET remaining=0 WHERE token=?").bind(job.options.scriptToken).run();
      const recovered = await request("/api/client", args, token);
      assert.equal(recovered.id, child.id, "A retry consumed the remaining RPC budget");
      await request("/api/client", {...args, idempotencyKey:"over-budget"}, token, 429);
      return { nested: nested.result.data };
    }
    assert.equal(job.lane, "nested");
    return { count: 3 };
  };
  const scripted = await finish(
    await submit("script", { source: "return mcp.getPlayers()" }),
  );
  assert.equal(scripted.state, "completed", JSON.stringify(scripted));
  assert.equal(scripted.result.data.result.nested.count, 3);
  assert.ok(delivered.some((j) => j.lane === "nested"));
  const root = delivered.findLast((j) => j.options?.scriptToken);
  await request(
    "/api/client",
    {
      action: "tool",
      clientId: root.clientId,
      epoch: "epoch",
      parentRequest: root.id,
      lease: root.lease,
      scriptToken: root.options.scriptToken,
      name: "get-players",
      arguments: {},
      idempotencyKey: "expired",
    },
    token,
    403,
  );
  groups++;
  const host = await request(
    "/api/client",
    { action: "host-register", clientId: "alpha", epoch: "host" },
    token,
  );
  await request(
    "/api/client",
    {
      action: "host-poll",
      clientId: "alpha",
      epoch: host.epoch,
      hostId: "wrong",
    },
    token,
    409,
  );
  const nativeCall = await submit("list-roblox-windows");
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(
    !delivered.some((j) => j.options?.nativeHost),
    "Native operation leaked into executor evaluations",
  );
  const hostPoll = await request(
    "/api/client",
    {
      action: "host-poll",
      clientId: "alpha",
      epoch: host.epoch,
      hostId: host.hostId,
      capacity: 0,
    },
    token,
  );
  assert.equal(hostPoll.requests.length, 1);
  const nativeJob = hostPoll.requests[0];
  assert.equal(JSON.parse(nativeJob.code).operation, "list-roblox-windows");
  const reply = {
    action: "host-result",
    clientId: "alpha",
    epoch: host.epoch,
    hostId: host.hostId,
    id: nativeJob.id,
    lease: nativeJob.lease,
    ok: true,
    result: {
      values: [{ windows: [{ pid: 42, title: "Roblox" }] }],
      output: [],
    },
  };
  await request("/api/client", reply, token);
  await request("/api/client", reply, token);
  const nativeDone = await finish(nativeCall);
  assert.equal(nativeDone.result.data.windows[0].pid, 42);
  groups++;
  const trace = await finish(await submit("session-list"));
  assert.ok(JSON.stringify(trace.result.data).includes(agent));
  groups++;
} finally {
  stop = true;
  await clientLoop;
}
assert.deepEqual(failures, []);
console.log(
  `PASS: ${groups} executor bridge integration groups; 289 schemas, capability upgrade, routing/isolation, retries, handled errors, cancellation, restart detection, playbooks, nested RPC lanes and token lifecycle.`,
);

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const port = 3461;
const base = "http://127.0.0.1:" + port;
const password = "test-" + crypto.randomUUID();
const child = spawn(process.execPath, [".next/standalone/server.js"], {
  env: {
    ...process.env,
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    UPLINK_ADMIN_PASSWORD: password,
    UPLINK_DB_PATH: ":memory:",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let logs = "";
child.stdout.on("data", (v) => (logs += v));
child.stderr.on("data", (v) => (logs += v));
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(base + "/api/health");
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, logs);
  const login = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const dashboard = await fetch(base + "/api/dashboard", {
    headers: { cookie },
  });
  assert.equal(dashboard.status, 200);
  const { token } = await dashboard.json();
  const brief = await fetch(base + "/api/bridge?t=" + token);
  assert.equal(brief.status, 200);
  assert.equal((await brief.json()).reference.protocol, "uplink/3");
  const discovery = await fetch(base + "/.well-known/agent-bridge");
  assert.equal(discovery.status, 200);
  assert.equal((await discovery.json()).protocol, "uplink/3");
  const hello = await fetch(base + "/api/bridge?t=" + token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "hello", name: "Standalone test" }),
  });
  assert.equal(hello.status, 200);
  assert.ok((await hello.json()).data.agentId);
  const lua = await fetch(base + "/client.lua");
  assert.equal(lua.status, 200);
  assert.ok((await lua.text()).includes("ctx.checkpoint"));
  const page = await fetch(base);
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.ok(!html.includes("Command workspace"));
  assert.ok(!html.includes('class="brand-mark"'));
  assert.ok(html.includes("/favicon.svg"));
  const old = await fetch(base + "/api/admin/tools?t=" + token);
  assert.equal(old.status, 404);
  console.log(
    "PASS: production standalone HTTP health, login, authenticated dashboard, one-link protocol discovery, agent registration, bundled client, removed catalog, and favicon-preserving page.",
  );
} catch (e) {
  console.error(logs);
  throw e;
} finally {
  child.kill("SIGTERM");
}

#!/usr/bin/env node
// Official-SDK interop test: drives Uplink's /mcp endpoint with the OFFICIAL
// MCP TypeScript SDK client (StreamableHTTPClientTransport), including the
// OAuth flow (discovery -> DCR -> PKCE -> token) driven by plain HTTP calls.
//
// Run: node scripts/uplink_rebuild/mcp_sdk_client_test.mjs
// (needs the dev server on :3000)

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ListToolsResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { createHash, randomBytes } from "node:crypto";

const BASE = process.env.E2E_BASE || "http://localhost:3000";
let passed = 0;
let failed = 0;

function check(name, cond, detail = "") {
  if (cond) {
    passed += 1;
    console.log("  ok  " + name);
  } else {
    failed += 1;
    console.log("FAIL  " + name + "  " + String(detail).slice(0, 200));
  }
}

const b64url = (b) => Buffer.from(b).toString("base64url");

// ---------- 1. OAuth over plain HTTP ----------
console.log("[1] OAuth (discovery -> DCR -> PKCE -> token)");
const prMeta = await (await fetch(`${BASE}/.well-known/oauth-protected-resource`)).json();
check("protected resource metadata", prMeta.resource === `${BASE}/mcp`, prMeta);

const dcr = await fetch(`${BASE}/api/mcp/register`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    client_name: "Official SDK interop test",
    redirect_uris: ["https://chatgpt.com/api/mcp/callback"],
  }),
});
const client = await dcr.json();
check("dynamic client registration", dcr.status === 201 && client.client_id, client);

const verifier = b64url(randomBytes(48));
const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
const q = new URLSearchParams({
  response_type: "code",
  client_id: client.client_id,
  redirect_uri: client.redirect_uris[0],
  code_challenge: challenge,
  code_challenge_method: "S256",
  state: "interop",
});
const authRes = await fetch(`${BASE}/api/mcp/authorize?${q}`, { redirect: "manual" });
const reqId = new URL(authRes.headers.get("location")).searchParams.get("req");
check("authorization redirects to consent", authRes.status === 302 && reqId, authRes.status);

const ns = "v-interop-" + b64url(randomBytes(6)).toLowerCase().replace(/[^a-z0-9-]/g, "");
const decision = await fetch(`${BASE}/api/mcp/authorize/decision`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    req: reqId,
    approve: true,
    token: ns,
    scopes: ["sessions:read", "diagnostics:read"],
  }),
});
const decisionBody = await decision.json();
const code = new URL(decisionBody.redirect).searchParams.get("code");
check("consent approves + code issued", decision.status === 200 && code, decisionBody);

const tokRes = await fetch(`${BASE}/api/mcp/token`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: client.client_id,
    code_verifier: verifier,
    redirect_uri: client.redirect_uris[0],
  }),
});
const toks = await tokRes.json();
check("token exchange", tokRes.status === 200 && toks.access_token, toks);

// ---------- 2. Official SDK client: initialize + tools ----------
console.log("\n[2] official SDK client");
const mcp = new Client({ name: "InteropTestClient", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
  requestInit: { headers: { Authorization: `Bearer ${toks.access_token}` } },
});
await mcp.connect(transport);
check("SDK client connect (initialize negotiated)", true);

// bridge session for tools/call to target
const sid = "gl-interop-" + b64url(randomBytes(5)).toLowerCase().replace(/[^a-z0-9-]/g, "");
await fetch(`${BASE}/api/link/hello`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-link-token": ns },
  body: JSON.stringify({
    sid, placeId: 2753915549, placeName: "Interop", universeId: 9271746647,
    jobId: "interop", player: "InteropProbe", userId: 1, displayName: "InteropProbe",
    executor: "sdk", transport: "request",
  }),
});

const tools = await mcp.request({ method: "tools/list" }, ListToolsResultSchema);
check("tools/list via SDK client", Array.isArray(tools.tools) && tools.tools.length === 19, tools.tools?.length);
check("readOnlyHint annotations", tools.tools.every((t) => t.annotations?.readOnlyHint === true));

const sessionsRes = await mcp.callTool({ name: "list-authorized-sessions", arguments: {} });
const val = sessionsRes.structuredContent?.value ?? {};
check(
  "tools/call list-authorized-sessions via SDK client",
  sessionsRes.isError !== true && val.sessions?.[0]?.sid === sid,
  JSON.stringify(sessionsRes).slice(0, 160),
);

// ping through the SDK client
const pong = await mcp.ping();
check("ping via SDK client", pong !== undefined);

// session termination through the SDK client
await mcp.close();
check("SDK client close (DELETE session)", true);

// after close, a second client works (fresh connection)
const mcp2 = new Client({ name: "InteropTestClient2", version: "1.0.0" });
const transport2 = new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
  requestInit: { headers: { Authorization: `Bearer ${toks.access_token}` } },
});
await mcp2.connect(transport2);
const tools2 = await mcp2.request({ method: "tools/list" }, ListToolsResultSchema);
check("reconnect with a fresh session", tools2.tools.length === 19);
await mcp2.close();

console.log("\nPASSED %d / FAILED %d", passed, failed);
process.exit(failed ? 1 : 0);

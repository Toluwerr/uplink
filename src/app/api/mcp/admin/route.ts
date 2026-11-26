// Dashboard actions for the MCP integration. Auth is the bridge token (same
// as every dashboard endpoint). Actions:
//   { action: "test" }                  - real loopback MCP handshake against /mcp
//   { action: "revoke", grantId }       - revoke an authorization entirely
//   { action: "disconnect", sessionId } - terminate one live MCP connection
// The caller only ever sees/affects grants in their own namespace (master
// scope sees and can affect all).

import { NextResponse } from "next/server";
import { authFromRequest } from "@/lib/linkAuth";
import { mcpStore } from "@/lib/mcp/store";
import { terminateMcpSession, terminateGrantSessions } from "@/lib/mcp/sessions";
import { bridgeOriginFromHeaders } from "@/lib/bridgeOrigin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Real end-to-end handshake: temp grant -> initialize -> tools/list -> revoke. */
async function runConnectionTest(namespace: string): Promise<Record<string, unknown>> {
  const client = mcpStore.registerClient("Uplink connection test", []);
  const grant = mcpStore.createGrant(client, namespace, ["sessions:read", "diagnostics:read"]);
  const toks = mcpStore.issueTokens(grant);
  const base = `http://127.0.0.1:${process.env.PORT || "3000"}`;
  const headers = {
    authorization: `Bearer ${toks.accessToken}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  try {
    const t0 = Date.now();
    const initRes = await fetch(`${base}/mcp`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "Uplink connection test", version: "1.0" },
        },
      }),
    });
    if (!initRes.ok) {
      return { ok: false, step: "initialize", status: initRes.status, detail: await initRes.text() };
    }
    const initBody = (await initRes.json()) as {
      result?: { protocolVersion?: string; serverInfo?: { name?: string } };
      error?: { message?: string };
    };
    if (!initBody.result) {
      return { ok: false, step: "initialize", detail: initBody.error?.message ?? "no result" };
    }
    const sessionId = initRes.headers.get("mcp-session-id");

    const listRes = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { ...headers, ...(sessionId ? { "mcp-session-id": sessionId } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    });
    if (!listRes.ok) {
      return { ok: false, step: "tools/list", status: listRes.status, detail: await listRes.text() };
    }
    const listBody = (await listRes.json()) as {
      result?: { tools?: Array<{ name?: string }> };
      error?: { message?: string };
    };
    if (!listBody.result?.tools) {
      return { ok: false, step: "tools/list", detail: listBody.error?.message ?? "no tools" };
    }
    return {
      ok: true,
      protocolVersion: initBody.result.protocolVersion,
      serverName: initBody.result.serverInfo?.name,
      tools: listBody.result.tools.length,
      ms: Date.now() - t0,
    };
  } catch (e) {
    return { ok: false, step: "network", detail: e instanceof Error ? e.message : String(e) };
  } finally {
    // the test grant and its sessions are destroyed immediately
    mcpStore.revokeGrant(grant.id);
    await terminateGrantSessions(grant.id, "connection test finished");
  }
}

export async function POST(req: Request): Promise<Response> {
  const auth = authFromRequest(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { action?: unknown; grantId?: unknown; sessionId?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  const action = typeof body.action === "string" ? body.action : "";

  if (action === "test") {
    const origin = bridgeOriginFromHeaders(
      req.headers.get("host"),
      req.headers.get("x-forwarded-host"),
      req.headers.get("x-forwarded-proto"),
    );
    const result = await runConnectionTest(auth.token);
    return NextResponse.json({ ...result, origin, mcpUrl: `${origin}/mcp` });
  }

  if (action === "revoke") {
    const grantId = typeof body.grantId === "string" ? body.grantId : "";
    const grant = mcpStore.getGrant(grantId);
    if (!grant) return NextResponse.json({ error: "unknown grant" }, { status: 404 });
    if (grant.namespace !== auth.token && auth.scope !== "owner") {
      return NextResponse.json({ error: "not your grant" }, { status: 403 });
    }
    mcpStore.revokeGrant(grantId);
    await terminateGrantSessions(grantId, "grant revoked from dashboard");
    return NextResponse.json({ ok: true, revoked: grantId });
  }

  if (action === "disconnect") {
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
    const sess = mcpStore.getSession(sessionId);
    if (!sess) return NextResponse.json({ error: "unknown session" }, { status: 404 });
    if (sess.namespace !== auth.token && auth.scope !== "owner") {
      return NextResponse.json({ error: "not your connection" }, { status: 403 });
    }
    await terminateMcpSession(sessionId, "disconnected from dashboard");
    return NextResponse.json({ ok: true, disconnected: sessionId });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}

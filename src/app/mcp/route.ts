// Uplink MCP endpoint: HTTPS /mcp, Streamable HTTP transport (MCP spec
// 2025-11-25) using the official TypeScript SDK's Web-standard server
// transport. One transport+Server per MCP protocol session.
//
// Auth: every request must carry a valid MCP OAuth access token
// (Authorization: Bearer ...). Unauthenticated requests get 401 with a
// WWW-Authenticate header pointing at the protected-resource metadata
// (RFC 9728), which is how ChatGPT discovers the OAuth flow.

import { randomUUID } from "node:crypto";
import {
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  LATEST_PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
} from "@modelcontextprotocol/sdk/types.js";
import { mcpStore } from "@/lib/mcp/store";
import { resolveBearer } from "@/lib/mcp/auth";
import { createMcpServer } from "@/lib/mcp/server";
import { mcpTransports, registerCancelCloser, clearCancelClosers } from "@/lib/mcp/sessions";
import { bridgeOriginFromHeaders } from "@/lib/bridgeOrigin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MCP_MAX_BODY_BYTES = 256 * 1024; // 256 KiB request cap

function unauthorized(origin: string): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32001, message: "unauthorized: MCP OAuth access token required" },
      id: null,
    }),
    {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
      },
    },
  );
}

function jsonError(status: number, code: number, message: string): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code, message },
      id: null,
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

/**
 * Origin validation (defense in depth against browser-based attacks; the
 * bearer check is the real gate). Server-to-server clients send no Origin.
 * Allowed: same origin, the client's registered redirect origins, localhost
 * dev tooling. Everything else is a browser we did not authorize -> 403.
 */
function originAllowed(originHeader: string | null, ownOrigin: string, redirectOrigins: string[]): boolean {
  if (!originHeader) return true; // non-browser client (ChatGPT backend, SDK clients)
  if (originHeader === ownOrigin || originHeader === "null") return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(originHeader)) return true;
  return redirectOrigins.includes(originHeader);
}

function corsPreflight(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
      "Access-Control-Expose-Headers": "Mcp-Session-Id",
      "Access-Control-Max-Age": "86400",
    },
  });
}

export function OPTIONS(): Response {
  return corsPreflight();
}

export async function POST(req: Request): Promise<Response> {
  const origin = bridgeOriginFromHeaders(
    req.headers.get("host"),
    req.headers.get("x-forwarded-host"),
    req.headers.get("x-forwarded-proto"),
  );

  // ---- auth ----
  const auth = resolveBearer(req.headers.get("authorization"));
  if (!auth) return unauthorized(origin);

  // ---- origin check ----
  const client = mcpStore.getClient(
    mcpStore.getGrant(auth.grantId)?.clientId ?? "",
  );
  const redirectOrigins = (client?.redirectUris ?? [])
    .map((u) => {
      try {
        return new URL(u).origin;
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  if (!originAllowed(req.headers.get("origin"), origin, redirectOrigins)) {
    mcpStore.logAudit("auth-fail", client?.name ?? "", auth.grantId, "blocked cross-origin request", "error");
    return jsonError(403, -32001, "origin not allowed");
  }

  // ---- request size limit ----
  const declared = Number(req.headers.get("content-length") || "0");
  if (declared > MCP_MAX_BODY_BYTES) return jsonError(413, -32000, "request body too large");
  const raw = await req.text();
  if (raw.length > MCP_MAX_BODY_BYTES) return jsonError(413, -32000, "request body too large");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return jsonError(400, -32700, "invalid JSON");
  }

  const isInit =
    !Array.isArray(parsed) &&
    typeof parsed === "object" &&
    parsed !== null &&
    (parsed as { method?: string }).method === "initialize";

  const sessionIdHeader = req.headers.get("mcp-session-id");

  // ---- new session (must be an initialize request) ----
  if (!sessionIdHeader) {
    if (!isInit) {
      return jsonError(400, -32000, "missing session id: send an initialize request first");
    }

    // client metadata comes from the initialize params directly (the SDK fires
    // onsessioninitialized before the server's initialize handler runs)
    const p = (parsed as {
      params?: { clientInfo?: { name?: unknown; version?: unknown }; protocolVersion?: unknown };
    }).params ?? {};
    const clientName = String(p.clientInfo?.name ?? "unknown").slice(0, 80) || "unknown";
    const clientVersion = String(p.clientInfo?.version ?? "").slice(0, 40);
    const requestedProto = String(p.protocolVersion ?? "");
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedProto)
      ? requestedProto
      : LATEST_PROTOCOL_VERSION;

    let mcpSessionId = "";
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      enableJsonResponse: true,
      maxRequestBodySize: MCP_MAX_BODY_BYTES,
      onsessioninitialized: (sid) => {
        mcpSessionId = sid;
        mcpStore.openSession({
          id: sid,
          grantId: auth.grantId,
          namespace: auth.namespace,
          clientName,
          clientVersion,
          protocolVersion,
        });
      },
      onsessionclosed: (sid) => {
        mcpTransports.delete(sid);
        mcpStore.closeSession(sid, "client disconnect");
      },
    });
    const server = createMcpServer(auth);
    await server.connect(transport);
    try {
      const res = await transport.handleRequest(req, { parsedBody: parsed });
      if (mcpSessionId) mcpTransports.set(mcpSessionId, { transport, server });
      return res;
    } catch (e) {
      mcpTransports.delete(mcpSessionId);
      throw e;
    }
  }

  // ---- existing session ----
  const entry = mcpTransports.get(sessionIdHeader);
  if (!entry) {
    return jsonError(404, -32001, "session not found or expired; re-initialize");
  }
  const sess = mcpStore.getSession(sessionIdHeader);
  if (!sess || sess.closedAt !== null) {
    mcpTransports.delete(sessionIdHeader);
    return jsonError(404, -32001, "session is closed; re-initialize");
  }
  if (sess.grantId !== auth.grantId) {
    return jsonError(403, -32001, "session does not belong to this authorization");
  }
  mcpStore.touchSession(sessionIdHeader);

  // Register cancel closers: when a request in this POST is cancelled via
  // notifications/cancelled, the SDK drops its response (MCP semantics) which
  // would leave this HTTP POST unresolved. The closer delivers the -32800
  // error through the transport, resolving the pending response cleanly.
  const msgList = Array.isArray(parsed) ? parsed : [parsed];
  const requestIds = msgList
    .filter(
      (m): m is { id?: unknown } =>
        typeof m === "object" && m !== null && "method" in m && "id" in m,
    )
    .map((m) => m.id);
  for (const id of requestIds) {
    registerCancelCloser(sessionIdHeader, id, () => {
      void entry.transport
        .send({
          jsonrpc: "2.0",
          id,
          error: { code: -32800, message: "request cancelled by client" },
        } as never)
        .catch(() => undefined);
    });
  }
  try {
    return await entry.transport.handleRequest(req, { parsedBody: parsed });
  } finally {
    clearCancelClosers(sessionIdHeader, requestIds);
  }
}

export async function GET(req: Request): Promise<Response> {
  const origin = bridgeOriginFromHeaders(
    req.headers.get("host"),
    req.headers.get("x-forwarded-host"),
    req.headers.get("x-forwarded-proto"),
  );
  const bearer = req.headers.get("authorization");
  const auth = resolveBearer(bearer);
  if (!auth) return unauthorized(origin);

  const sessionIdHeader = req.headers.get("mcp-session-id");
  if (!sessionIdHeader) {
    return jsonError(405, -32000, "no standalone SSE stream without a session; connect via POST initialize");
  }
  const entry = mcpTransports.get(sessionIdHeader);
  if (!entry) return jsonError(404, -32001, "session not found or expired");
  const sess = mcpStore.getSession(sessionIdHeader);
  if (!sess || sess.closedAt !== null || sess.grantId !== auth.grantId) {
    return jsonError(404, -32001, "session not available");
  }
  mcpStore.touchSession(sessionIdHeader);
  return entry.transport.handleRequest(req);
}

export async function DELETE(req: Request): Promise<Response> {
  const origin = bridgeOriginFromHeaders(
    req.headers.get("host"),
    req.headers.get("x-forwarded-host"),
    req.headers.get("x-forwarded-proto"),
  );
  const bearer = req.headers.get("authorization");
  const auth = resolveBearer(bearer);
  if (!auth) return unauthorized(origin);

  const sessionIdHeader = req.headers.get("mcp-session-id");
  if (!sessionIdHeader) return jsonError(400, -32000, "missing session id");
  const entry = mcpTransports.get(sessionIdHeader);
  if (!entry) return jsonError(404, -32001, "session not found");
  const sess = mcpStore.getSession(sessionIdHeader);
  if (!sess || sess.grantId !== auth.grantId) {
    return jsonError(403, -32001, "session does not belong to this authorization");
  }
  const res = await entry.transport.handleRequest(req);
  mcpTransports.delete(sessionIdHeader);
  mcpStore.closeSession(sessionIdHeader, "client requested termination");
  return res;
}

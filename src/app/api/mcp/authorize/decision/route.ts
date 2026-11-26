// The user's consent decision. The page posts { req, approve, token, scopes }.
// `token` is the user's bridge token (their namespace credential) - it is the
// ONLY place a bridge token is used in the MCP flow, and it is never returned
// to the AI client: the client only ever sees freshly-minted scoped MCP
// tokens. The master token is rejected here (owner-scope access must not be
// delegated to AI clients).

import { NextResponse } from "next/server";
import { mcpStore } from "@/lib/mcp/store";
import { LINK_TOKEN } from "@/lib/linkConfig";
import { store } from "@/lib/linkStore";
import { knownScopes, MCP_SCOPES } from "@/lib/mcp/tools";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  const ipKey =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("host") || "unknown";
  if (!mcpStore.rateAllow(`decision:${ipKey}`, 30)) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }

  let body: { req?: unknown; approve?: unknown; token?: unknown; scopes?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }

  const reqId = typeof body.req === "string" ? body.req : "";
  const approve = body.approve === true;
  const token = typeof body.token === "string" ? body.token.trim() : "";
  const scopeList = Array.isArray(body.scopes)
    ? knownScopes(body.scopes.filter((s): s is string => typeof s === "string"))
    : [];

  const authReq = mcpStore.getAuthRequest(reqId);
  if (!authReq) return NextResponse.json({ error: "expired or unknown request" }, { status: 404 });
  const client = mcpStore.getClient(authReq.clientId);
  if (!client) return NextResponse.json({ error: "unknown client" }, { status: 400 });

  const redirectWith = (params: Record<string, string>): Response => {
    const e = new URL(authReq.redirectUri);
    for (const [k, v] of Object.entries(params)) e.searchParams.set(k, v);
    if (authReq.state) e.searchParams.set("state", authReq.state);
    return NextResponse.json({ ok: true, redirect: e.toString() });
  };

  if (!approve) {
    mcpStore.logAudit("authorize-deny", client.name, null, "user denied", "error");
    return redirectWith({ error: "access_denied", error_description: "the user denied the request" });
  }

  // the account being linked: a bridge token namespace (never the master token)
  if (!token || token.length > 200) {
    return NextResponse.json({ error: "link a valid bridge token first" }, { status: 400 });
  }
  if (token === LINK_TOKEN) {
    return NextResponse.json(
      { error: "the master token cannot be linked to an AI client; use your personal visitor token" },
      { status: 403 },
    );
  }

  // scopes: subset of what was requested; sessions:read is the minimum
  const allowed = authReq.scopes.filter((s) => scopeList.includes(s));
  const scopes = allowed.length > 0 ? allowed : (["sessions:read"] as never);
  if (!scopes.includes("sessions:read")) scopes.unshift("sessions:read" as never);

  const code = mcpStore.issueCode({ ...authReq, scopes }, token);
  const sessions = store.listSessionsValue(token) as { sessions?: unknown[] };
  mcpStore.logAudit(
    "authorize-ok",
    client.name,
    null,
    `linked namespace ${token.slice(0, 6)}… (${(sessions.sessions ?? []).length} session(s))`,
  );
  return redirectWith({ code: code.code });
}

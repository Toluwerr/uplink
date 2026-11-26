// Consent-page data: what the pending authorization request asks for.
// Requires the request id (random, short-lived) - no namespace data here.

import { NextResponse } from "next/server";
import { mcpStore } from "@/lib/mcp/store";
import { MCP_SCOPES } from "@/lib/mcp/tools";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  const reqId = new URL(req.url).searchParams.get("req") ?? "";
  const authReq = mcpStore.getAuthRequest(reqId);
  if (!authReq) {
    return NextResponse.json({ error: "expired" }, { status: 404 });
  }
  const client = mcpStore.getClient(authReq.clientId);
  return NextResponse.json({
    ok: true,
    clientName: client?.name ?? "Unknown client",
    redirectUri: authReq.redirectUri,
    scopes: MCP_SCOPES.filter((s) => authReq.scopes.includes(s.id)),
  });
}

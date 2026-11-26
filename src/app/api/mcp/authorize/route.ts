// OAuth 2.1 authorization endpoint (GET): validates the client's authorization
// request (response_type=code, registered redirect_uri, PKCE S256) and sends
// the user's browser to the consent page (/authorize) with a short-lived,
// server-stored request id. Parameters live server-side so the consent page
// cannot be tampered with.

import { NextResponse } from "next/server";
import { mcpStore } from "@/lib/mcp/store";
import { knownScopes, MCP_SCOPES } from "@/lib/mcp/tools";
import { baseOrigin } from "@/lib/mcp/auth";
import { bridgeOriginFromHeaders } from "@/lib/bridgeOrigin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  const origin = bridgeOriginFromHeaders(
    req.headers.get("host"),
    req.headers.get("x-forwarded-host"),
    req.headers.get("x-forwarded-proto"),
  );
  const url = new URL(req.url);
  const p = url.searchParams;

  const responseType = p.get("response_type") ?? "";
  const clientId = p.get("client_id") ?? "";
  const redirectUri = p.get("redirect_uri") ?? "";
  const codeChallenge = p.get("code_challenge") ?? "";
  const codeChallengeMethod = p.get("code_challenge_method") ?? "";
  const state = p.get("state") ?? "";
  const resource = p.get("resource") ?? `${baseOrigin(origin)}/mcp`;

  const bad = (code: string, desc: string): Response => {
    // if the client is known and the redirect_uri is registered, errors go back
    // to the client per RFC 6749 4.1.2.1; otherwise surface as a plain 400.
    const client = mcpStore.getClient(clientId);
    if (client && client.redirectUris.includes(redirectUri)) {
      const e = new URL(redirectUri);
      e.searchParams.set("error", code);
      e.searchParams.set("error_description", desc);
      if (state) e.searchParams.set("state", state);
      return NextResponse.redirect(e.toString(), 302);
    }
    return NextResponse.json({ error: code, error_description: desc }, { status: 400 });
  };

  if (responseType !== "code") return bad("unsupported_response_type", "only response_type=code is supported");
  const client = mcpStore.getClient(clientId);
  if (!client) return bad("invalid_client", "unknown client_id");
  if (!client.redirectUris.includes(redirectUri))
    return bad("invalid_request", "redirect_uri is not registered for this client");
  if (!codeChallenge || codeChallengeMethod !== "S256")
    return bad("invalid_request", "PKCE with code_challenge_method=S256 is required");

  // scopes: requested or the default read-only set
  const requested = (p.get("scope") ?? "").split(/[\s+]+/).filter(Boolean);
  const scopes = requested.length > 0 ? knownScopes(requested) : (MCP_SCOPES.filter((s) => s.default).map((s) => s.id) as never);
  if (scopes.length === 0)
    return bad("invalid_scope", `supported scopes: ${MCP_SCOPES.map((s) => s.id).join(" ")}`);

  const authReq = mcpStore.createAuthRequest({
    clientId,
    redirectUri,
    codeChallenge,
    scopes,
    state,
    resource,
  });
  mcpStore.logAudit("authorize-request", client.name, null, "authorization started");

  return NextResponse.redirect(`${baseOrigin(origin)}/authorize?req=${authReq.id}`, 302);
}

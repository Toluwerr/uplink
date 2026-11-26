// OAuth 2.1 token endpoint: authorization_code (PKCE S256, public client)
// and refresh_token grants for the MCP integration.

import { mcpStore } from "@/lib/mcp/store";
import { verifyPkce } from "@/lib/mcp/auth";
import { safeEqual } from "@/lib/mcp/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function err(status: number, code: string, desc: string): Response {
  return Response.json({ error: code, error_description: desc }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: Request): Promise<Response> {
  const ipKey =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("host") || "unknown";
  if (!mcpStore.rateAllow(`token:${ipKey}`, 30)) {
    return err(429, "invalid_request", "too many token requests");
  }

  const ctype = req.headers.get("content-type") ?? "";
  let params: URLSearchParams;
  if (ctype.includes("application/json")) {
    let j: Record<string, unknown>;
    try {
      j = (await req.json()) as Record<string, unknown>;
    } catch {
      return err(400, "invalid_request", "body must be JSON");
    }
    params = new URLSearchParams();
    for (const [k, v] of Object.entries(j)) if (typeof v === "string") params.set(k, v);
  } else {
    const form = await req.text();
    params = new URLSearchParams(form);
  }

  const grantType = params.get("grant_type") ?? "";
  const clientId = params.get("client_id") ?? "";

  if (grantType === "authorization_code") {
    const code = params.get("code") ?? "";
    const codeVerifier = params.get("code_verifier") ?? "";
    const redirectUri = params.get("redirect_uri") ?? "";
    if (!code || !codeVerifier || !clientId) {
      return err(400, "invalid_request", "code, code_verifier and client_id are required");
    }
    const c = mcpStore.takeCode(code);
    if (!c) {
      mcpStore.logAudit("auth-fail", clientId.slice(0, 12), null, "bad or replayed authorization code", "error");
      return err(400, "invalid_grant", "authorization code is invalid, expired or already used");
    }
    c.used = true;
    if (!safeEqual(c.clientId, clientId)) {
      return err(400, "invalid_grant", "client_id mismatch");
    }
    if (redirectUri && redirectUri !== c.redirectUri) {
      return err(400, "invalid_grant", "redirect_uri mismatch");
    }
    if (!verifyPkce(c.codeChallenge, codeVerifier)) {
      mcpStore.logAudit("auth-fail", clientId.slice(0, 12), null, "PKCE verification failed", "error");
      return err(400, "invalid_grant", "PKCE verification failed");
    }
    const client = mcpStore.getClient(c.clientId);
    if (!client) return err(400, "invalid_grant", "unknown client");
    const grant = mcpStore.createGrant(client, c.namespace, c.scopes);
    const toks = mcpStore.issueTokens(grant);
    mcpStore.logAudit("token-issue", client.name, grant.id, "authorization_code");
    return Response.json(
      {
        access_token: toks.accessToken,
        token_type: "Bearer",
        expires_in: toks.expiresIn,
        refresh_token: toks.refreshToken,
        scope: c.scopes.join(" "),
      },
      { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } },
    );
  }

  if (grantType === "refresh_token") {
    const refreshToken = params.get("refresh_token") ?? "";
    if (!refreshToken) return err(400, "invalid_request", "refresh_token is required");
    const rt = mcpStore.refreshAccessToken(refreshToken);
    if (!rt) {
      mcpStore.logAudit("auth-fail", "", null, "bad refresh token", "error");
      return err(400, "invalid_grant", "refresh token is invalid, expired or revoked");
    }
    mcpStore.logAudit("token-refresh", "", rt.accessToken ? "" : "", "refresh_token");
    return Response.json(
      {
        access_token: rt.accessToken,
        token_type: "Bearer",
        expires_in: rt.expiresIn,
      },
      { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } },
    );
  }

  return err(400, "unsupported_grant_type", "supported grant types: authorization_code, refresh_token");
}

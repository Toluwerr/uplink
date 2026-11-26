// RFC 7591 OAuth 2.0 Dynamic Client Registration. ChatGPT registers itself
// here before starting the authorization-code flow. Uplink accepts public
// clients only (no client secret; PKCE is mandatory).

import { mcpStore } from "@/lib/mcp/store";
import { bridgeOriginFromHeaders } from "@/lib/bridgeOrigin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_REDIRECT_URIS = 8;

function isHttpUrl(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 512) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export async function POST(req: Request): Promise<Response> {
  const origin = bridgeOriginFromHeaders(
    req.headers.get("host"),
    req.headers.get("x-forwarded-host"),
    req.headers.get("x-forwarded-proto"),
  );

  if (!mcpStore.rateAllow("dcr:global", 30)) {
    return Response.json({ error: "invalid_request", error_description: "too many registrations" }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "invalid_client_metadata", error_description: "body must be JSON" }, { status: 400 });
  }

  const redirectUris = body.redirect_uris;
  if (!Array.isArray(redirectUris) || redirectUris.length === 0 || redirectUris.length > MAX_REDIRECT_URIS) {
    return Response.json(
      { error: "invalid_redirect_uri", error_description: `redirect_uris must be a non-empty array (max ${MAX_REDIRECT_URIS})` },
      { status: 400 },
    );
  }
  if (!redirectUris.every(isHttpUrl)) {
    return Response.json(
      { error: "invalid_redirect_uri", error_description: "every redirect_uri must be an absolute http(s) URL" },
      { status: 400 },
    );
  }

  const name =
    typeof body.client_name === "string" && body.client_name.trim().length > 0
      ? body.client_name.trim().slice(0, 80)
      : "Unnamed MCP client";

  const client = mcpStore.registerClient(name, redirectUris as string[]);

  return Response.json(
    {
      client_id: client.id,
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      client_id_issued_at: Math.floor(client.createdAt / 1000),
      registration_client_uri: `${origin}/api/mcp/register`,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

// RFC 8414 OAuth 2.0 Authorization Server Metadata for Uplink's first-party
// authorization server (the AS that guards /mcp). Served at
// /.well-known/oauth-authorization-server.

import { authorizationServerMetadata } from "@/lib/mcp/auth";
import { bridgeOriginFromHeaders } from "@/lib/bridgeOrigin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  const origin = bridgeOriginFromHeaders(
    req.headers.get("host"),
    req.headers.get("x-forwarded-host"),
    req.headers.get("x-forwarded-proto"),
  );
  return Response.json(authorizationServerMetadata(origin), {
    headers: { "Cache-Control": "no-store" },
  });
}

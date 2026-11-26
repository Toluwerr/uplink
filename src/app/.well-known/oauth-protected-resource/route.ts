// RFC 9728 OAuth 2.0 Protected Resource Metadata for the MCP endpoint.
// Served at /.well-known/oauth-protected-resource - this is how MCP clients
// (including ChatGPT) discover where to authorize.

import { protectedResourceMetadata } from "@/lib/mcp/auth";
import { bridgeOriginFromHeaders } from "@/lib/bridgeOrigin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  const origin = bridgeOriginFromHeaders(
    req.headers.get("host"),
    req.headers.get("x-forwarded-host"),
    req.headers.get("x-forwarded-proto"),
  );
  return Response.json(protectedResourceMetadata(origin), {
    headers: { "Cache-Control": "no-store" },
  });
}

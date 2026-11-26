// RFC 7009 OAuth 2.0 Token Revocation. The client (or the dashboard, via the
// mcp admin route) posts a token to kill it. Unknown tokens still return 200
// per the RFC (no information leak).

import { mcpStore } from "@/lib/mcp/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  const ctype = req.headers.get("content-type") ?? "";
  let params: URLSearchParams;
  if (ctype.includes("application/json")) {
    let j: Record<string, unknown>;
    try {
      j = (await req.json()) as Record<string, unknown>;
    } catch {
      return Response.json({ error: "invalid_request" }, { status: 400 });
    }
    params = new URLSearchParams();
    for (const [k, v] of Object.entries(j)) if (typeof v === "string") params.set(k, v);
  } else {
    params = new URLSearchParams(await req.text());
  }

  const token = params.get("token") ?? "";
  if (!token) return Response.json({ error: "invalid_request" }, { status: 400 });
  mcpStore.revokeToken(token);
  return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}

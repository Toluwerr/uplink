import { authFromRequest } from "@/lib/linkAuth";
import { store } from "@/lib/linkStore";

export const dynamic = "force-dynamic";

/**
 * Daemon command poll. Returns text "id\ncode" when a command is queued,
 * otherwise an empty 200. Silent on auth/sid mismatch (never leaks existence).
 * Each poll refreshes session presence - a polling client is a live client.
 */
export async function GET(req: Request) {
  const auth = authFromRequest(req);
  if (!auth.ok) return new Response("", { status: 200 });

  const url = new URL(req.url);
  const sid = url.searchParams.get("sid") || "";
  if (!sid) return new Response("", { status: 200 });

  const payload = store.takeCmd(auth.token, sid);
  return new Response(payload ?? "", {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

import { NextResponse } from "next/server";
import { authFromRequest } from "@/lib/linkAuth";
import { store } from "@/lib/linkStore";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = authFromRequest(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { model?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    body = {}; // tolerated: an empty body just connects as generic
  }
  const model = typeof body.model === "string" ? body.model : null;
  const ua = req.headers.get("user-agent");
  return NextResponse.json(store.agentConnect(auth.token, ua, model));
}

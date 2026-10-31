import { NextResponse } from "next/server";
import { authFromRequest } from "@/lib/linkAuth";
import { store } from "@/lib/linkStore";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = authFromRequest(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { sid?: string; events?: unknown; state?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }

  store.postEvent(auth.token, body as never); // unknown sid is silently ok
  return NextResponse.json({ ok: true });
}

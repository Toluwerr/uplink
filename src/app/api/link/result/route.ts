import { NextResponse } from "next/server";
import { authFromRequest } from "@/lib/linkAuth";
import { store } from "@/lib/linkStore";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = authFromRequest(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { sid?: string; id?: number; ok?: boolean; value?: unknown; error?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }

  const res = store.postResult(auth.token, body);
  if (!res.ok) return NextResponse.json({ error: "unknown cmd" }, { status: 404 });
  return NextResponse.json(res);
}

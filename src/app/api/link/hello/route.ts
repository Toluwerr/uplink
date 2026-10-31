import { NextResponse } from "next/server";
import { authFromRequest } from "@/lib/linkAuth";
import { store, HelloPayload } from "@/lib/linkStore";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = authFromRequest(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: HelloPayload;
  try {
    body = (await req.json()) as HelloPayload;
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }

  const res = store.hello(auth.token, body);
  if (!body.sid || typeof body.sid !== "string" || body.sid.length === 0)
    return NextResponse.json({ error: "bad sid" }, { status: 400 });
  if (!res.ok) return NextResponse.json({ error: "bad sid" }, { status: 400 });
  return NextResponse.json(res);
}

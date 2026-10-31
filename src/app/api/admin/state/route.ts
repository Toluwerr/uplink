import { NextResponse } from "next/server";
import { authFromRequest } from "@/lib/linkAuth";
import { store } from "@/lib/linkStore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = authFromRequest(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  return NextResponse.json(store.stateFor(auth.token, auth.scope));
}

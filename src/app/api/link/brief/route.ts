import { NextResponse } from "next/server";
import { authFromRequest } from "@/lib/linkAuth";
import { store } from "@/lib/linkStore";
import { bridgeOriginFromHeaders } from "@/lib/bridgeOrigin";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = authFromRequest(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const origin = bridgeOriginFromHeaders(
    req.headers.get("host"),
    req.headers.get("x-forwarded-host"),
    req.headers.get("x-forwarded-proto"),
  );
  const brief = store.briefFor(auth.token, auth.scope, origin);
  return NextResponse.json(brief);
}

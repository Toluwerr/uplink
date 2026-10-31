import { NextResponse } from "next/server";
import { resolveGameCover } from "@/lib/robloxAssets";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const placeIdRaw = (url.searchParams.get("placeId") || "").trim();
  const universeRaw = (url.searchParams.get("universeId") || "").trim();
  const placeId = Number(placeIdRaw);
  if (!placeIdRaw || !Number.isFinite(placeId) || placeId <= 0)
    return NextResponse.json({ error: "bad placeId" }, { status: 400 });

  const universeId = Number.isFinite(Number(universeRaw)) && Number(universeRaw) > 0 ? Number(universeRaw) : null;
  const target = await resolveGameCover(placeId, universeId);
  if (!target) return NextResponse.json({ error: "no cover" }, { status: 404 });
  return NextResponse.redirect(target, 302);
}

import { NextResponse } from "next/server";
import { resolveAvatar } from "@/lib/robloxAssets";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const user = (url.searchParams.get("user") || "").trim();
  if (!user) return NextResponse.json({ error: "no avatar" }, { status: 404 });

  const target = await resolveAvatar(user);
  if (!target) return NextResponse.json({ error: "no avatar" }, { status: 404 });
  return NextResponse.redirect(target, 302);
}

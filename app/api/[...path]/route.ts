import { handle } from "../../../lib/bridge";
import { initializeDatabase } from "../../../lib/db";
import { authRoute } from "../../../lib/auth";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
async function route(req: Request) {
  try {
    const path = new URL(req.url).pathname;
    if (path.startsWith("/api/auth/"))
      return authRoute(req, path.split("/").pop()!);
    await initializeDatabase();
    return handle(req);
  } catch (e) {
    console.error(e);
    return Response.json(
      {
        ok: false,
        error: {
          code: "STARTUP_FAILED",
          message:
            "The bridge database is unavailable. Check the server configuration.",
        },
      },
      { status: 503 },
    );
  }
}
export const GET = route;
export const POST = route;
export const PUT = route;
export const DELETE = route;

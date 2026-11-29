import { discovery } from "../../../lib/protocol";
export function GET() {
  return Response.json(discovery, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}

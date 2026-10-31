import { NextResponse } from "next/server";
import { authFromRequest } from "@/lib/linkAuth";
import { store } from "@/lib/linkStore";
import {
  TOOLS,
  TOOL_GROUPS,
  renderToolLua,
  MissingArgError,
  isServerTool,
} from "@/lib/bridgeTools";
import { WAIT_MS } from "@/lib/linkConfig";

export const dynamic = "force-dynamic";

const NO_CLIENT =
  "no client connected for your sessions - run the executor snippet from the site";

export async function GET(req: Request) {
  const auth = authFromRequest(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ groups: TOOL_GROUPS, tools: TOOLS });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function POST(req: Request) {
  const t0 = Date.now();
  const auth = authFromRequest(req);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { name?: unknown; args?: unknown; sid?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name : "";
  const args =
    body.args && typeof body.args === "object" && !Array.isArray(body.args)
      ? (body.args as Record<string, unknown>)
      : {};
  const sid = typeof body.sid === "string" && body.sid.length > 0 ? body.sid : undefined;
  const ua = req.headers.get("user-agent");

  // every tool call refreshes agent presence (auto-connect if absent)
  store.agentTouch(auth.token, ua);

  const def = TOOLS.find((t) => t.name === name);
  if (!def) {
    store.pushActivity(auth.token, {
      kind: "tool",
      label: name,
      status: "error",
      detail: `unknown tool ${name}`,
    });
    return NextResponse.json({ error: `unknown tool ${name}` }, { status: 404 });
  }

  // server-side tools answer instantly
  if (isServerTool(name)) {
    const value =
      name === "list-sessions" ? store.listSessionsValue(auth.token) : store.trafficValue(auth.token, args);
    store.pushActivity(auth.token, {
      kind: "tool",
      label: name,
      status: "ok",
      ms: 0,
      detail: JSON.stringify(value),
    });
    return NextResponse.json({ ok: true, tool: name, value, roundTripMs: 0 });
  }

  // client tools: render the Lua payload for the game client
  let code: string;
  try {
    code = renderToolLua(name, args);
  } catch (e) {
    if (e instanceof MissingArgError) {
      store.pushActivity(auth.token, {
        kind: "tool",
        label: name,
        status: "error",
        detail: `missing required arg ${e.arg}`,
      });
      return NextResponse.json({ error: `missing required arg ${e.arg}` }, { status: 400 });
    }
    throw e;
  }

  const cmd = store.enqueue(auth.token, name, code, sid);
  if (!cmd) {
    store.pushActivity(auth.token, {
      kind: "tool",
      label: name,
      status: "error",
      detail: NO_CLIENT,
    });
    return NextResponse.json({ error: NO_CLIENT }, { status: 409 });
  }

  store.pushActivity(auth.token, {
    id: `t-${cmd.id}`,
    kind: "tool",
    label: name,
    status: "running",
    detail: "",
    t: cmd.queuedAt,
  });

  const deadline = t0 + WAIT_MS;
  for (;;) {
    await sleep(150);
    const c = store.getCmd(cmd.id);
    if (c && c.status === "done") {
      const ms = Date.now() - t0;
      store.patchActivity(
        `t-${cmd.id}`,
        c.ok ? "ok" : "error",
        ms,
        c.ok ? String(c.value ?? "null") : String(c.errorText ?? "error"),
      );
      const resp: Record<string, unknown> = {
        ok: c.ok === true,
        tool: name,
        roundTripMs: ms,
        id: cmd.id,
      };
      if (c.ok) resp.value = c.value ?? "null";
      else resp.error = c.errorText ?? "error";
      return NextResponse.json(resp);
    }
    if (Date.now() >= deadline) break;
  }

  const ms = Date.now() - t0;
  const TIMEOUT = "game client did not answer in time";
  store.patchActivity(`t-${cmd.id}`, "error", ms, TIMEOUT);
  return NextResponse.json({ error: TIMEOUT, roundTripMs: ms, id: cmd.id }, { status: 504 });
}

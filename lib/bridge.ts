import { database } from "./db";
import { sessionOwner } from "./auth";
import { tools, validateArgs, toolCode } from "./tools";
const now = () => Date.now();
const db = () => database;
const decode = (s: any, fallback: any = {}) => {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
};
export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
async function body(req: Request) {
  const raw = await req.text();
  if (raw.length > 300000) throw new ApiError("Request exceeds 300 KB.", 413);
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new ApiError("Invalid JSON body.");
  }
}
const owner = sessionOwner;
async function workspace(req: Request) {
  const url = new URL(req.url);
  const token = req.headers.get("x-link-token") || url.searchParams.get("t");
  const uid = await owner(req);
  const row = token
    ? await db()
        .prepare("SELECT * FROM workspaces WHERE token = ?")
        .bind(token)
        .first<any>()
    : uid
      ? await db()
          .prepare("SELECT * FROM workspaces WHERE owner = ?")
          .bind(uid)
          .first<any>()
      : null;
  if (!row)
    throw new ApiError(
      "A valid workspace token or signed-in owner is required.",
      401,
    );
  if (
    req.method !== "GET" &&
    !token &&
    req.headers.get("origin") &&
    req.headers.get("origin") !== url.origin
  )
    throw new ApiError("Cross-origin browser writes are not allowed.", 403);
  return row;
}
async function emit(w: string, sid: string, kind: string, data: unknown) {
  await db()
    .prepare(
      "INSERT INTO events (workspace,sid,kind,data,created_at) VALUES (?,?,?,?,?)",
    )
    .bind(w, sid, kind, JSON.stringify(data), now())
    .run();
}
async function session(w: string, sid: string) {
  return db()
    .prepare("SELECT * FROM sessions WHERE workspace=? AND sid=?")
    .bind(w, sid)
    .first<any>();
}
const online = (s: any) => !s.disconnected && now() - s.last_seen < 25000;
async function expire(w: string) {
  await db()
    .prepare(
      "UPDATE commands SET status='expired',result=?,completed_at=? WHERE workspace=? AND status IN ('queued','running') AND created_at<?",
    )
    .bind(
      JSON.stringify({
        ok: false,
        error: "The client did not answer before the command expired.",
      }),
      now(),
      w,
      now() - 60000,
    )
    .run();
}
export async function snapshot(w: string) {
  await expire(w);
  const [ss, cs, es, as, totals] = await Promise.all([
    db()
      .prepare(
        "SELECT * FROM sessions WHERE workspace=? ORDER BY last_seen DESC LIMIT 100",
      )
      .bind(w)
      .all<any>(),
    db()
      .prepare(
        "SELECT id,sid,name,args,status,origin,result,created_at,completed_at FROM commands WHERE workspace=? ORDER BY id DESC LIMIT 100",
      )
      .bind(w)
      .all<any>(),
    db()
      .prepare(
        "SELECT * FROM events WHERE workspace=? ORDER BY id DESC LIMIT 150",
      )
      .bind(w)
      .all<any>(),
    db()
      .prepare(
        "SELECT * FROM agents WHERE workspace=? ORDER BY last_seen DESC LIMIT 20",
      )
      .bind(w)
      .all<any>(),
    db()
      .prepare(
        "SELECT (SELECT count(*) FROM commands WHERE workspace=?) AS commands,(SELECT count(*) FROM events WHERE workspace=?) AS events,(SELECT count(*) FROM commands WHERE workspace=? AND status='error') AS errors",
      )
      .bind(w, w, w)
      .first<any>(),
  ]);
  return {
    sessions: ss.results.map((s) => ({
      ...s,
      info: decode(s.info),
      state: decode(s.state),
      online: online(s),
    })),
    commands: cs.results.map((c) => ({
      ...c,
      args: decode(c.args),
      result: decode(c.result, null),
    })),
    events: es.results.map((e) => ({ ...e, data: decode(e.data) })),
    agents: as.results.map((a) => ({
      ...a,
      online: now() - a.last_seen < 90000,
    })),
    totals,
  };
}
async function queue(req: Request, w: any, b: any) {
  const tool = tools.find((t) => t.name === b.name);
  if (!tool) throw new ApiError("Unknown tool.", 404);
  let args: Record<string, unknown>;
  try {
    args = validateArgs(tool, b.args || {});
  } catch (e) {
    throw new ApiError((e as Error).message);
  }
  const origin =
    req.headers.has("x-link-token") || new URL(req.url).searchParams.has("t")
      ? "Agent"
      : "Workspace";
  const complete = async (value: unknown) => {
    const at = now();
    const r = await db()
      .prepare(
        "INSERT INTO commands (workspace,sid,name,args,code,status,origin,result,created_at,completed_at) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id",
      )
      .bind(
        w.id,
        b.sid || "",
        tool.name,
        JSON.stringify(args),
        "",
        "success",
        origin,
        JSON.stringify({ ok: true, value }),
        at,
        at,
      )
      .first<any>();
    await emit(w.id, b.sid || "", "result", {
      id: r.id,
      name: tool.name,
      ok: true,
    });
    return { ok: true, id: r.id, status: "success", value };
  };
  if (tool.name === "list-sessions")
    return complete((await snapshot(w.id)).sessions);
  if (tool.name === "remote-traffic") {
    const rows = await db()
      .prepare(
        "SELECT * FROM events WHERE workspace=? AND kind='remote' ORDER BY id DESC LIMIT 1000",
      )
      .bind(w.id)
      .all<any>();
    return complete(
      rows.results
        .map((e) => ({ ...e, data: decode(e.data) }))
        .filter(
          (e) =>
            (!b.sid || e.sid === b.sid) &&
            (!args.remote ||
              String(e.data.remote).includes(String(args.remote))) &&
            (!args.method || e.data.method === args.method),
        )
        .slice(0, Math.min(100, Number(args.limit) || 40)),
    );
  }
  let sid = b.sid;
  if (!sid) {
    const ss = await db()
      .prepare(
        "SELECT * FROM sessions WHERE workspace=? AND disconnected=0 AND last_seen>?",
      )
      .bind(w.id, now() - 25000)
      .all<any>();
    if (ss.results.length !== 1)
      throw new ApiError(
        ss.results.length
          ? "Select a session before running a tool."
          : "Link a client before running this tool.",
        409,
      );
    sid = ss.results[0].sid;
  }
  const s = await session(w.id, sid);
  if (!s || !online(s))
    throw new ApiError(
      "This session is offline. Reconnect the client first.",
      409,
    );
  const outstanding = await db()
    .prepare(
      "SELECT count(*) AS n FROM commands WHERE workspace=? AND sid=? AND status IN ('queued','running') AND created_at>?",
    )
    .bind(w.id, sid, now() - 60000)
    .first<any>();
  if (outstanding.n >= 8)
    throw new ApiError("This session already has 8 pending commands.", 429);
  const code =
    tool.name === "execute-lua" ? String(args.code) : toolCode(tool.name, args);
  if (code.length > 100000) throw new ApiError("Code exceeds 100 KB.", 413);

  const result = await db()
    .prepare(
      "INSERT INTO commands (workspace,sid,name,args,code,status,origin,created_at) VALUES (?,?,?,?,?,?,?,?) RETURNING id",
    )
    .bind(
      w.id,
      sid,
      tool.name,
      JSON.stringify(args),
      code,
      "queued",
      origin,
      now(),
    )
    .first<any>();
  await emit(w.id, sid, "command", { id: result.id, name: tool.name, origin });
  return { ok: true, id: result.id, status: "queued", sid };
}
function checkSid(value: unknown) {
  if (typeof value !== "string" || !value || value.length > 180)
    throw new ApiError("A valid session id is required.");
  return value;
}
export async function route(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\//, "");
  if (path === "bootstrap") {
    const uid = await owner(req);
    if (!uid) throw new ApiError("Sign in to open your workspace.", 401);
    if (req.method !== "GET") throw new ApiError("Method not allowed.", 405);
    let w = await db()
      .prepare("SELECT * FROM workspaces WHERE owner=?")
      .bind(uid)
      .first<any>();
    if (!w) {
      await db()
        .prepare(
          "INSERT OR IGNORE INTO workspaces (id,owner,token,created_at) VALUES (?,?,?,?)",
        )
        .bind(
          crypto.randomUUID(),
          uid,
          "up_" +
            crypto.randomUUID().replaceAll("-", "") +
            crypto.randomUUID().replaceAll("-", ""),
          now(),
        )
        .run();
      w = await db()
        .prepare("SELECT * FROM workspaces WHERE owner=?")
        .bind(uid)
        .first<any>();
    }
    return json({
      workspaceId: w.id,
      token: w.token,
      serviceAccess: "",
      tools,
      version: "2.0",
      ...(await snapshot(w.id)),
    });
  }
  if (path === "health" && req.method === "GET") return json({ok:true, service:"Uplink", version:"2.1.0"});
  const w = await workspace(req);
  if (path === "stream") {
    const encoder = new TextEncoder();
    let count = 0;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const stream = new ReadableStream({
      start(controller) {
        const stop = () => {
          stopped = true;
          clearTimeout(timer);
          try {
            controller.close();
          } catch {}
        };
        req.signal.addEventListener("abort", stop, { once: true });
        const tick = async () => {
          if (stopped) return;
          try {
            controller.enqueue(
              encoder.encode(
                "data: " + JSON.stringify(await snapshot(w.id)) + "\n\n",
              ),
            );
            count++;
            if (count >= 18) {
              stop();
              return;
            }
          } catch {
            stop();
            return;
          }
          timer = setTimeout(tick, 2500);
        };
        void tick();
      },
      cancel() {
        stopped = true;
        clearTimeout(timer);
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }
  if (path === "admin/state" && req.method === "GET")
    return json(await snapshot(w.id));
  if (path === "admin/tools" && req.method === "GET")
    return json({ tools, groups: [...new Set(tools.map((t) => t.group))] });
  if (path === "admin/tools" && req.method === "POST") {
    const b = await body(req);
    const r = await queue(req, w, b);
    if (r.id && r.status === "queued" && b.wait !== false) {
      const started = now();
      while (now() - started < 24000) {
        const c = await db()
          .prepare(
            "SELECT status,result FROM commands WHERE workspace=? AND id=?",
          )
          .bind(w.id, r.id)
          .first<any>();
        if (c?.result)
          return json({
            ...decode(c.result),
            id: r.id,
            roundTripMs: now() - started,
          });
        await new Promise((resolve) => setTimeout(resolve, 650));
      }
      return json(
        {
          ...r,
          pending: true,
          message: "Queued; retrieve the result with GET /api/commands/" + r.id,
        },
        202,
      );
    }
    return json(r, r.status === "queued" ? 202 : 200);
  }
  if (path.startsWith("commands/")) {
    const id = Number(path.split("/")[1]);
    if (!Number.isSafeInteger(id)) throw new ApiError("Invalid command id.");
    const c = await db()
      .prepare("SELECT * FROM commands WHERE workspace=? AND id=?")
      .bind(w.id, id)
      .first<any>();
    if (!c) throw new ApiError("Command not found.", 404);
    if (req.method === "POST") {
      const b = await body(req);
      if (b.action !== "cancel") throw new ApiError("Unknown command action.");
      const changed = await db()
        .prepare(
          "UPDATE commands SET status='cancelled',completed_at=? WHERE workspace=? AND id=? AND status='queued' RETURNING id",
        )
        .bind(now(), w.id, id)
        .first();
      if (!changed)
        throw new ApiError("Only queued commands can be cancelled.", 409);
      await emit(w.id, c.sid, "cancelled", { id });
      return json({ ok: true });
    }
    if (req.method === "GET")
      return json({
        ...c,
        args: decode(c.args),
        result: decode(c.result, null),
      });
  }
  if (path === "admin/session" && req.method === "POST") {
    const b = await body(req);
    const sid = checkSid(b.sid);
    if (b.action !== "unlink") throw new ApiError("Unknown session action.");
    const s = await session(w.id, sid);
    if (!s) throw new ApiError("Session not found.", 404);
    await db()
      .prepare("UPDATE sessions SET disconnected=2 WHERE workspace=? AND sid=?")
      .bind(w.id, sid)
      .run();
    await db()
      .prepare(
        "UPDATE commands SET status='cancelled',completed_at=? WHERE workspace=? AND sid=? AND status='queued'",
      )
      .bind(now(), w.id, sid)
      .run();
    await emit(w.id, sid, "disconnected", {
      reason: "Unlinked from workspace",
    });
    return json({ ok: true });
  }
  if (path === "agent/connect" && req.method === "POST") {
    const b = await body(req);
    const name = String(b.name || "AI agent").slice(0, 80);
    const model = String(b.model || "").slice(0, 80);
    const id = String(b.id || crypto.randomUUID()).slice(0, 180);
    await db()
      .prepare(
        "INSERT INTO agents (id,workspace,name,model,connected_at,last_seen) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,name=excluded.name,model=excluded.model WHERE workspace=excluded.workspace",
      )
      .bind(w.id + ":" + id, w.id, name, model, now(), now())
      .run();
    await emit(w.id, "", "agent", { name, model });
    return json({ ok: true, id, name, heartbeat: "/api/agent/heartbeat" });
  }
  if (path === "agent/heartbeat" && req.method === "POST") {
    const b = await body(req);
    const r = await db()
      .prepare(
        "UPDATE agents SET last_seen=? WHERE id=? AND workspace=? RETURNING id",
      )
      .bind(now(), w.id + ":" + b.id, w.id)
      .first();
    if (!r) throw new ApiError("Agent not found.", 404);
    return json({ ok: true });
  }
  if (path === "agent/disconnect" && req.method === "POST") {
    const b = await body(req);
    await db()
      .prepare("UPDATE agents SET last_seen=0 WHERE id=? AND workspace=?")
      .bind(w.id + ":" + b.id, w.id)
      .run();
    return json({ ok: true });
  }
  if (path === "link/brief" && req.method === "GET")
    return json({
      name: "Uplink",
      version: "2.1.0",
      token: req.headers.get("x-link-token") || url.searchParams.get("t"),
      baseUrl: url.origin,
      auth: "Send the workspace token as x-link-token, or as ?t= on each API request.",
      workflow: [
        "POST /api/agent/connect with {name,model}; preserve the returned id.",
        "GET /api/admin/state; choose a session explicitly when multiple clients are online.",
        "POST /api/admin/tools with {name,args,sid}. Use wait:false to enqueue without waiting.",
        "GET /api/commands/:id to retrieve pending results.",
        "POST /api/agent/heartbeat with {id} every 30 seconds while working; disconnect when finished.",
      ],
      tools,
    });
  if (path === "link/hello" && req.method === "POST") {
    const b = await body(req);
    const sid = checkSid(b.sid);
    const info = { ...b };
    delete info.sid;
    const old = await session(w.id, sid);
    if (old?.disconnected === 2)
      throw new ApiError(
        "Session unlinked. Run a new setup snippet to reconnect.",
        403,
      );
    await db()
      .prepare(
        "INSERT INTO sessions (id,workspace,sid,info,state,created_at,last_seen,disconnected) VALUES (?,?,?,?,?,?,?,0) ON CONFLICT(id) DO UPDATE SET info=excluded.info,last_seen=excluded.last_seen,disconnected=0",
      )
      .bind(
        w.id + ":" + sid,
        w.id,
        sid,
        JSON.stringify(info),
        "{}",
        now(),
        now(),
      )
      .run();
    await emit(w.id, sid, "connected", {
      player: info.player,
      place: info.publicName || info.placeName,
    });
    return json({ ok: true, sid });
  }
  if (path === "link/cmd" && req.method === "GET") {
    const sid = checkSid(url.searchParams.get("sid"));
    const s = await session(w.id, sid);
    if (!s || s.disconnected)
      return new Response("0\n", {
        status: s?.disconnected === 2 ? 403 : 409,
        headers: { "Cache-Control": "no-store" },
      });
    await db()
      .prepare("UPDATE sessions SET last_seen=? WHERE workspace=? AND sid=?")
      .bind(now(), w.id, sid)
      .run();
    await expire(w.id);
    const c = await db()
      .prepare(
        "UPDATE commands SET status='running',delivered_at=? WHERE id=(SELECT id FROM commands WHERE workspace=? AND sid=? AND status='queued' ORDER BY id LIMIT 1) AND status='queued' RETURNING id,code",
      )
      .bind(now(), w.id, sid)
      .first<any>();
    return new Response(c ? c.id + "\n" + c.code : "0\n", {
      headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    });
  }
  if (path === "link/event" && req.method === "POST") {
    const b = await body(req);
    const sid = checkSid(b.sid);
    const s = await session(w.id, sid);
    if (!s || s.disconnected)
      throw new ApiError(
        "Session not registered.",
        s?.disconnected === 2 ? 403 : 409,
      );
    const state = b.state ? JSON.stringify(b.state) : s.state;
    await db()
      .prepare(
        "UPDATE sessions SET state=?,last_seen=? WHERE workspace=? AND sid=?",
      )
      .bind(state, now(), w.id, sid)
      .run();
    if (Array.isArray(b.events) && b.events.length) {
      await db().batch(
        b.events.slice(0, 100).map((e: any) =>
          db()
            .prepare(
              "INSERT INTO events (workspace,sid,kind,data,created_at) VALUES (?,?,?,?,?)",
            )
            .bind(
              w.id,
              sid,
              String(e.kind || "log").slice(0, 30),
              JSON.stringify(e.data || {}),
              now(),
            ),
        ),
      );
    }
    return json({ ok: true });
  }
  if (path === "link/result" && req.method === "POST") {
    const b = await body(req);
    const sid = checkSid(b.sid);
    if (typeof b.ok !== "boolean")
      throw new ApiError("A boolean result status is required.");
    const r = {
      ok: b.ok,
      ...(b.ok
        ? { value: b.value ?? null }
        : { error: String(b.error || "Unknown client error").slice(0, 2000) }),
    };
    const c = await db()
      .prepare(
        "UPDATE commands SET status=?,result=?,completed_at=? WHERE workspace=? AND sid=? AND id=? AND status='running' RETURNING id,name",
      )
      .bind(
        b.ok ? "success" : "error",
        JSON.stringify(r),
        now(),
        w.id,
        sid,
        b.id,
      )
      .first<any>();
    if (!c) throw new ApiError("No matching running command.", 409);
    await emit(w.id, sid, b.ok ? "result" : "error", {
      id: b.id,
      name: c.name,
      ...r,
    });
    return json({ ok: true });
  }
  if (path === "link/disconnect" && req.method === "POST") {
    const b = await body(req);
    const sid = checkSid(b.sid);
    await db()
      .prepare("UPDATE sessions SET disconnected=1 WHERE workspace=? AND sid=?")
      .bind(w.id, sid)
      .run();
    await db()
      .prepare(
        "UPDATE commands SET status='cancelled',completed_at=? WHERE workspace=? AND sid=? AND status='queued'",
      )
      .bind(now(), w.id, sid)
      .run();
    await emit(w.id, sid, "disconnected", {});
    return json({ ok: true });
  }
  throw new ApiError("Endpoint not found.", 404);
}

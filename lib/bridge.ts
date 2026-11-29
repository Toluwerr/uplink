import { createHash } from "node:crypto";
import { database as db } from "./db";
import { sessionOwner, originAllowed, publicBaseUrl } from "./auth";
import { discovery, PROTOCOL } from "./protocol";
const now = () => Date.now();
const parse = (s: any, f: any = {}) => {
  try {
    return JSON.parse(s);
  } catch {
    return f;
  }
};
const terminal = new Set(["completed", "failed", "cancelled", "expired"]);
export class BridgeError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    public extra: Record<string, any> = {},
  ) {
    super(message);
  }
}
export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
export async function readBody(req: Request) {
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 512000)
    throw new BridgeError(
      "PAYLOAD_TOO_LARGE",
      "Keep the request below 512 KB.",
      413,
    );
  let b;
  try {
    b = JSON.parse(raw);
  } catch {
    throw new BridgeError("INVALID_JSON", "Send a JSON object.", 400);
  }
  if (!b || typeof b !== "object" || Array.isArray(b))
    throw new BridgeError("INVALID_REQUEST", "Send a JSON object.", 400);
  return b;
}
function string(v: any, name: string, max = 180) {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw new BridgeError(
      "INVALID_ARGUMENT",
      name + " must be a non-empty string of at most " + max + " characters.",
    );
  return v;
}
function number(v: any, fallback: number, min: number, max: number) {
  if (v === undefined) return fallback;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)
    throw new BridgeError(
      "INVALID_ARGUMENT",
      `Expected a number between ${min} and ${max}.`,
    );
  return Math.floor(v);
}
export async function ownerWorkspace(req: Request) {
  const owner = sessionOwner(req);
  if (!owner)
    throw new BridgeError(
      "AUTH_REQUIRED",
      "Sign in to open this dashboard.",
      401,
    );
  let w = await db
    .prepare("SELECT * FROM workspaces WHERE owner=?")
    .bind(owner)
    .first<any>();
  if (!w) {
    await db
      .prepare(
        "INSERT OR IGNORE INTO workspaces (id,owner,token,created_at) VALUES (?,?,?,?)",
      )
      .bind(
        crypto.randomUUID(),
        owner,
        "up_" +
          crypto.randomUUID().replaceAll("-", "") +
          crypto.randomUUID().replaceAll("-", ""),
        now(),
      )
      .run();
    w = await db
      .prepare("SELECT * FROM workspaces WHERE owner=?")
      .bind(owner)
      .first<any>();
  }
  return w;
}
async function authorize(req: Request) {
  const u = new URL(req.url);
  const token =
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    req.headers.get("x-link-token") ||
    u.searchParams.get("t");
  if (token) {
    const w = await db
      .prepare("SELECT * FROM workspaces WHERE token=?")
      .bind(token)
      .first<any>();
    if (!w)
      throw new BridgeError(
        "AUTH_REQUIRED",
        "Use a valid private connection token.",
        401,
      );
    return w;
  }
  return ownerWorkspace(req);
}
async function event(w: string, c: string | null, kind: string, data: any) {
  await db
    .prepare(
      "INSERT INTO bridge_events (workspace,client_id,kind,data,created) VALUES (?,?,?,?,?)",
    )
    .bind(w, c, kind, JSON.stringify(data), now())
    .run();
}
async function expire(w: string) {
  await db
    .prepare(
      "UPDATE bridge_requests SET state='expired',finished=?,result=? WHERE workspace=? AND state IN ('queued','running','cancel_requested') AND deadline<?",
    )
    .bind(
      now(),
      JSON.stringify({
        error: "The request deadline elapsed. Applied changes may remain.",
      }),
      w,
      now(),
    )
    .run();
  await db
    .prepare("DELETE FROM bridge_requests WHERE workspace=? AND finished<?")
    .bind(w, now() - 86400000)
    .run();
  await db
    .prepare(
      "DELETE FROM bridge_events WHERE workspace=? AND id NOT IN (SELECT id FROM bridge_events WHERE workspace=? ORDER BY id DESC LIMIT 2000)",
    )
    .bind(w, w)
    .run();
}
function clientView(c: any) {
  return {
    id: c.id,
    name: c.name,
    info: parse(c.info),
    context: parse(c.context),
    capabilities: parse(c.capabilities),
    created: c.created,
    seen: c.seen,
    disabled: !!c.disabled,
    online: !c.disabled && now() - c.seen < 20000,
  };
}
function runView(r: any) {
  return {
    id: r.id,
    clientId: r.client_id,
    agentId: r.agent_id,
    label: r.label,
    state: r.state,
    created: r.created,
    started: r.started,
    finished: r.finished,
    result: parse(r.result, null),
  };
}
export async function dashboard(w: string) {
  await expire(w);
  const [cs, as, rs, es] = await Promise.all([
    db
      .prepare(
        "SELECT * FROM bridge_clients WHERE workspace=? ORDER BY seen DESC LIMIT 100",
      )
      .bind(w)
      .all<any>(),
    db
      .prepare(
        "SELECT * FROM bridge_agents WHERE workspace=? ORDER BY seen DESC LIMIT 30",
      )
      .bind(w)
      .all<any>(),
    db
      .prepare(
        "SELECT * FROM bridge_requests WHERE workspace=? AND state IN ('queued','running','cancel_requested') ORDER BY created DESC LIMIT 50",
      )
      .bind(w)
      .all<any>(),
    db
      .prepare(
        "SELECT * FROM bridge_events WHERE workspace=? ORDER BY id DESC LIMIT 80",
      )
      .bind(w)
      .all<any>(),
  ]);
  const data = {
    clients: cs.results.map(clientView),
    agents: as.results.map((a) => ({
      id: a.id,
      name: a.name,
      version: a.version,
      seen: a.seen,
      online: now() - a.seen < 90000,
    })),
    active: rs.results.map(runView),
    events: es.results.map((e) => ({
      id: e.id,
      clientId: e.client_id,
      kind: e.kind,
      data: parse(e.data),
      created: e.created,
    })),
  };
  return {
    ...data,
    revision: createHash("sha1").update(JSON.stringify(data)).digest("hex"),
  };
}
async function selectClient(w: string, id?: string) {
  if (id) {
    const c = await db
      .prepare("SELECT * FROM bridge_clients WHERE workspace=? AND id=?")
      .bind(w, id)
      .first<any>();
    if (!c)
      throw new BridgeError(
        "CLIENT_NOT_FOUND",
        "Observe the bridge and select a returned client id.",
        404,
      );
    if (!clientView(c).online)
      throw new BridgeError(
        "CLIENT_OFFLINE",
        "Reconnect the client before submitting work.",
        409,
        { clientId: id, next: { action: "observe" } },
      );
    return c;
  }
  const cs = await db
    .prepare(
      "SELECT * FROM bridge_clients WHERE workspace=? AND disabled=0 AND seen>?",
    )
    .bind(w, now() - 20000)
    .all<any>();
  if (!cs.results.length)
    throw new BridgeError(
      "NO_CLIENT",
      "Link a Roblox client, then observe again.",
      409,
      { next: { action: "observe" } },
    );
  if (cs.results.length > 1)
    throw new BridgeError(
      "SELECT_CLIENT",
      "Choose a client id explicitly.",
      409,
      {
        clients: cs.results.map(clientView),
        next: {
          action: "run",
          clientId: "Choose a returned id",
          code: "return ctx.snapshot()",
        },
      },
    );
  return cs.results[0];
}
async function getRun(w: string, id: any) {
  string(id, "id");
  const r = await db
    .prepare("SELECT * FROM bridge_requests WHERE workspace=? AND id=?")
    .bind(w, id)
    .first<any>();
  if (!r)
    throw new BridgeError(
      "REQUEST_NOT_FOUND",
      "This request does not exist or its retained result has expired.",
      404,
    );
  return r;
}
async function cancel(w: string, id: string) {
  const r = await getRun(w, id);
  if (r.state === "queued")
    await db
      .prepare(
        "UPDATE bridge_requests SET state='cancelled',finished=? WHERE workspace=? AND id=? AND state='queued'",
      )
      .bind(now(), w, id)
      .run();
  else if (r.state === "running")
    await db
      .prepare(
        "UPDATE bridge_requests SET state='cancel_requested' WHERE workspace=? AND id=? AND state='running'",
      )
      .bind(w, id)
      .run();
  return runView(await getRun(w, id));
}
async function waitFor(w: string, id: string, ms: number, signal: AbortSignal) {
  const end = now() + ms;
  let r = await getRun(w, id);
  while (!terminal.has(r.state) && now() < end && !signal.aborted) {
    await new Promise((res) => setTimeout(res, Math.min(250, end - now())));
    r = await getRun(w, id);
  }
  return {
    ...runView(r),
    pending: !terminal.has(r.state),
    next: terminal.has(r.state)
      ? undefined
      : { action: "result", id, waitMs: 20000 },
  };
}
async function enqueue(w: string, b: any) {
  const code = string(b.code, "code", 100000);
  if (Buffer.byteLength(code) > 100000)
    throw new BridgeError("INVALID_ARGUMENT", "Code must fit within 100 KB.");
  const key =
    b.idempotencyKey === undefined
      ? null
      : string(b.idempotencyKey, "idempotencyKey", 180);
  const fingerprintFor = (id: string) =>
    createHash("sha256")
      .update(JSON.stringify([id, code]))
      .digest("hex");
  if (key) {
    const old = await db
      .prepare(
        "SELECT * FROM bridge_requests WHERE workspace=? AND request_key=?",
      )
      .bind(w, key)
      .first<any>();
    if (old) {
      if (
        (b.clientId && b.clientId !== old.client_id) ||
        old.fingerprint !== fingerprintFor(old.client_id)
      )
        throw new BridgeError(
          "IDEMPOTENCY_CONFLICT",
          "This key already identifies different code or a different client.",
        );
      return {
        ...runView(old),
        replayed: true,
        pending: !terminal.has(old.state),
        next: terminal.has(old.state)
          ? undefined
          : { action: "result", id: old.id, waitMs: 20000 },
      };
    }
  }
  const c = await selectClient(w, b.clientId);
  const fingerprint = fingerprintFor(c.id);
  const id = crypto.randomUUID();
  const created = now();
  const deadline = created + number(b.timeoutMs, 60000, 1000, 300000);
  await db
    .prepare(
      "INSERT OR IGNORE INTO bridge_requests (id,workspace,client_id,epoch,agent_id,label,code,state,request_key,fingerprint,created,deadline) SELECT ?,?,?,?,?,?,?,'queued',?,?,?,? WHERE (SELECT count(*) FROM bridge_requests WHERE workspace=? AND client_id=? AND state IN ('queued','running','cancel_requested'))<16",
    )
    .bind(
      id,
      w,
      c.id,
      c.epoch,
      b.agentId || null,
      String(b.label || "Evaluation").slice(0, 80),
      code,
      key,
      fingerprint,
      created,
      deadline,
      w,
      c.id,
    )
    .run();
  const row = await db
    .prepare(
      "SELECT * FROM bridge_requests WHERE workspace=? AND " +
        (key ? "request_key=?" : "id=?"),
    )
    .bind(w, key || id)
    .first<any>();
  if (!row)
    throw new BridgeError(
      "CLIENT_BUSY",
      "Wait for a result or cancel a pending request.",
      429,
      { retryAfterMs: 1000 },
    );
  if (row.fingerprint !== fingerprint)
    throw new BridgeError(
      "IDEMPOTENCY_CONFLICT",
      "This key already identifies different work.",
    );
  return {
    ...runView(row),
    replayed: row.id !== id,
    pending: !terminal.has(row.state),
    next: terminal.has(row.state)
      ? undefined
      : { action: "result", id: row.id, waitMs: 20000 },
  };
}
async function agentRequest(req: Request, w: any, b: any) {
  if (b.agentId) {
    const a = await db
      .prepare(
        "UPDATE bridge_agents SET seen=? WHERE workspace=? AND id=? RETURNING id",
      )
      .bind(now(), w.id, b.agentId)
      .first();
    if (!a)
      throw new BridgeError(
        "AGENT_NOT_FOUND",
        "Connect with hello and use its returned agentId.",
        404,
      );
  }
  await expire(w.id);
  switch (b.action) {
    case "hello": {
      const id = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO bridge_agents (id,workspace,name,version,created,seen) VALUES (?,?,?,?,?,?)",
        )
        .bind(
          id,
          w.id,
          String(b.name || "Agent").slice(0, 80),
          String(b.version || "").slice(0, 80),
          now(),
          now(),
        )
        .run();
      await event(w.id, null, "agent", {
        name: String(b.name || "Agent").slice(0, 80),
      });
      return {
        agentId: id,
        ...(await dashboard(w.id)),
        protocol: discovery,
        next: { action: "observe", agentId: id },
      };
    }
    case "observe": {
      const after = number(b.after, 0, 0, Number.MAX_SAFE_INTEGER);
      const wait = number(b.waitMs, 0, 0, 20000);
      const until = now() + wait;
      let data;
      do {
        data = await dashboard(w.id);
        if (
          data.events.some((e) => e.id > after) ||
          now() >= until ||
          req.signal.aborted
        )
          break;
        await new Promise((r) => setTimeout(r, 500));
      } while (true);
      if (b.clientId && !data.clients.some((c) => c.id === b.clientId))
        throw new BridgeError(
          "CLIENT_NOT_FOUND",
          "Use a client id returned by observe.",
          404,
        );
      const clients = b.clientId
        ? data.clients.filter((c) => c.id === b.clientId)
        : data.clients;
      return {
        state: clients.some((c) => c.online) ? "connected" : "waiting",
        clients,
        agents: data.agents,
        active: data.active.filter(
          (r) => !b.clientId || r.clientId === b.clientId,
        ),
        events: data.events.filter(
          (e) => e.id > after && (!b.clientId || e.clientId === b.clientId),
        ),
        cursor: Math.max(after, ...data.events.map((e) => e.id)),
      };
    }
    case "run": {
      const result = await enqueue(w.id, b);
      const wait = number(b.waitMs, 0, 0, 20000);
      return wait
        ? {
            ...(await waitFor(w.id, result.id, wait, req.signal)),
            replayed: !!result.replayed,
          }
        : result;
    }
    case "batch": {
      if (
        !Array.isArray(b.requests) ||
        !b.requests.length ||
        b.requests.length > 8
      )
        throw new BridgeError(
          "INVALID_BATCH",
          "Submit between 1 and 8 requests.",
        );
      const results = [];
      for (const item of b.requests) {
        try {
          results.push({
            ok: true,
            ...(await enqueue(w.id, { ...b, ...item })),
          });
        } catch (e) {
          results.push({
            ok: false,
            error: {
              code: (e as BridgeError).code || "REQUEST_FAILED",
              message: (e as Error).message,
            },
          });
        }
      }
      return { results };
    }
    case "result":
      return waitFor(w.id, b.id, number(b.waitMs, 0, 0, 20000), req.signal);
    case "cancel":
      return cancel(w.id, b.id);
    case "goodbye":
      string(b.agentId, "agentId");
      await db
        .prepare("UPDATE bridge_agents SET seen=0 WHERE workspace=? AND id=?")
        .bind(w.id, b.agentId)
        .run();
      return { state: "disconnected" };
    default:
      throw new BridgeError(
        "UNKNOWN_ACTION",
        "Read the protocol and send a supported action.",
        400,
        { next: { action: "hello", name: "Your agent" } },
      );
  }
}
async function clientRequest(w: any, b: any) {
  const id = string(b.clientId, "clientId");
  const epoch = string(b.epoch, "epoch");
  const existing = await db
    .prepare("SELECT * FROM bridge_clients WHERE id=?")
    .bind(id)
    .first<any>();
  if (existing && existing.workspace !== w.id)
    throw new BridgeError(
      "CLIENT_NOT_FOUND",
      "Use a new client identifier.",
      404,
    );
  if (existing?.disabled)
    throw new BridgeError(
      "CLIENT_REVOKED",
      "Run a new client setup snippet to reconnect.",
      403,
    );
  if (b.action === "register") {
    if (
      !b.info ||
      typeof b.info !== "object" ||
      !b.capabilities ||
      typeof b.capabilities !== "object"
    )
      throw new BridgeError(
        "INVALID_ARGUMENT",
        "Registration needs info and capabilities objects.",
      );
    if (existing && existing.epoch !== epoch)
      await db
        .prepare(
          "UPDATE bridge_requests SET state='cancelled',finished=?,result=? WHERE workspace=? AND client_id=? AND state IN ('queued','running','cancel_requested')",
        )
        .bind(
          now(),
          JSON.stringify({
            error: "The client restarted; old requests were not replayed.",
          }),
          w.id,
          id,
        )
        .run();
    await db
      .prepare(
        "INSERT INTO bridge_clients (id,workspace,epoch,name,info,capabilities,created,seen) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET epoch=excluded.epoch,name=excluded.name,info=excluded.info,capabilities=excluded.capabilities,seen=excluded.seen",
      )
      .bind(
        id,
        w.id,
        epoch,
        String(b.name || "Roblox client").slice(0, 80),
        JSON.stringify(b.info),
        JSON.stringify(b.capabilities),
        now(),
        now(),
      )
      .run();
    if (!existing || existing.epoch !== epoch)
      await event(w.id, id, "client", { name: b.name || "Roblox client" });
    return { clientId: id, intervalMs: 1000 };
  }
  if (!existing || existing.epoch !== epoch)
    throw new BridgeError(
      "REGISTER_REQUIRED",
      "Register the current client runtime first.",
      409,
    );
  if (b.action === "disconnect") {
    await db
      .prepare(
        "UPDATE bridge_clients SET seen=0 WHERE id=? AND workspace=? AND epoch=?",
      )
      .bind(id, w.id, epoch)
      .run();
    await db
      .prepare(
        "UPDATE bridge_requests SET state='cancelled',finished=?,result=? WHERE workspace=? AND client_id=? AND epoch=? AND state IN ('queued','running','cancel_requested')",
      )
      .bind(
        now(),
        JSON.stringify({ error: "The client disconnected." }),
        w.id,
        id,
        epoch,
      )
      .run();
    return { state: "disconnected" };
  }
  if (b.action === "poll") {
    await expire(w.id);
    const context =
      b.context && typeof b.context === "object"
        ? JSON.stringify(b.context)
        : existing.context;
    await db
      .prepare(
        "UPDATE bridge_clients SET seen=?,context=? WHERE id=? AND workspace=? AND epoch=?",
      )
      .bind(now(), context, id, w.id, epoch)
      .run();
    if (Array.isArray(b.events) && b.events.length)
      await db.batch(
        b.events
          .slice(0, 60)
          .map((e: any) =>
            db
              .prepare(
                "INSERT INTO bridge_events (workspace,client_id,kind,data,created) VALUES (?,?,?,?,?)",
              )
              .bind(
                w.id,
                id,
                String(e.kind || "context").slice(0, 30),
                JSON.stringify(e.data ?? null),
                now(),
              ),
          ),
      );
    const cancellations = await db
      .prepare(
        "SELECT id FROM bridge_requests WHERE workspace=? AND client_id=? AND epoch=? AND state IN ('cancel_requested','expired') AND started IS NOT NULL",
      )
      .bind(w.id, id, epoch)
      .all<any>();
    const jobs = [];
    const capacity = number(b.capacity, 2, 0, 2);
    for (let i = 0; i < capacity; i++) {
      const lease = crypto.randomUUID();
      const r = await db
        .prepare(
          "UPDATE bridge_requests SET state='running',lease=?,started=? WHERE id=(SELECT id FROM bridge_requests WHERE workspace=? AND client_id=? AND epoch=? AND state='queued' AND deadline>? ORDER BY created LIMIT 1) AND state='queued' AND (SELECT count(*) FROM bridge_requests WHERE workspace=? AND client_id=? AND epoch=? AND state IN ('running','cancel_requested'))<2 RETURNING id,code,lease,deadline",
        )
        .bind(lease, now(), w.id, id, epoch, now(), w.id, id, epoch)
        .first<any>();
      if (!r) break;
      jobs.push(r);
    }
    return {
      requests: jobs,
      cancel: cancellations.results.map((c) => c.id),
      intervalMs: jobs.length ? 500 : 1000,
    };
  }
  if (b.action === "result") {
    string(b.id, "id");
    string(b.lease, "lease");
    if (b.state !== "cancelled" && typeof b.ok !== "boolean")
      throw new BridgeError(
        "INVALID_ARGUMENT",
        "A result needs a boolean ok value.",
      );
    const r = await db
      .prepare(
        "SELECT * FROM bridge_requests WHERE id=? AND workspace=? AND client_id=? AND epoch=? AND lease=?",
      )
      .bind(b.id, w.id, id, epoch, b.lease)
      .first<any>();
    if (!r)
      throw new BridgeError(
        "RESULT_MISMATCH",
        "Use the request id and lease from the delivered request.",
        409,
      );
    if (terminal.has(r.state)) return { accepted: true, duplicate: true };
    const state =
      b.state === "cancelled"
        ? "cancelled"
        : b.ok === true
          ? "completed"
          : "failed";
    const value = b.result ?? { error: String(b.error || "Evaluation failed") };
    await db
      .prepare(
        "UPDATE bridge_requests SET state=?,result=?,finished=? WHERE id=? AND workspace=? AND state IN ('running','cancel_requested')",
      )
      .bind(state, JSON.stringify(value), now(), r.id, w.id)
      .run();
    if (state === "failed")
      await event(w.id, id, "error", {
        message: value.error || b.error || "Evaluation failed",
      });
    return { accepted: true };
  }
  throw new BridgeError(
    "UNKNOWN_ACTION",
    "Use register, poll, result, or disconnect.",
  );
}
export async function handle(req: Request) {
  const path = new URL(req.url).pathname;
  const requestId = crypto.randomUUID();
  let correlation = requestId;
  try {
    if (path === "/api/health")
      return json({ ok: true, protocol: PROTOCOL, version: "3.0.0" });
    if (path === "/.well-known/agent-bridge") return json(discovery);
    if (req.method !== "GET" && req.method !== "POST")
      throw new BridgeError("METHOD_NOT_ALLOWED", "Use GET or POST.", 405);
    if (req.method === "POST" && !originAllowed(req))
      throw new BridgeError(
        "ORIGIN_REJECTED",
        "Use a same-origin request or a non-browser client.",
        403,
      );
    if (path === "/api/bridge") {
      const w = await authorize(req);
      if (req.method === "GET")
        return json({
          ok: true,
          protocol: PROTOCOL,
          requestId,
          connection: {
            endpoint: "/api/bridge",
            token:
              req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
              req.headers.get("x-link-token") ||
              new URL(req.url).searchParams.get("t") ||
              undefined,
          },
          reference: discovery,
          state: await dashboard(w.id),
        });
      const b = await readBody(req);
      if (b.requestId !== undefined)
        correlation = string(b.requestId, "requestId");
      return json({
        ok: true,
        protocol: PROTOCOL,
        requestId: correlation,
        data: await agentRequest(req, w, b),
      });
    }
    if (path === "/api/client") {
      if (req.method !== "POST")
        throw new BridgeError("METHOD_NOT_ALLOWED", "Use POST.", 405);
      return json({
        ok: true,
        data: await clientRequest(await authorize(req), await readBody(req)),
      });
    }
    if (path === "/api/dashboard") {
      const w = await ownerWorkspace(req);
      return json({
        token: w.token,
        baseUrl: publicBaseUrl(req),
        protocol: PROTOCOL,
        ...(await dashboard(w.id)),
      });
    }
    if (path === "/api/dashboard/action") {
      const w = await ownerWorkspace(req);
      const b = await readBody(req);
      if (b.action === "revoke") {
        string(b.clientId, "clientId");
        const row = await db
          .prepare(
            "UPDATE bridge_clients SET disabled=1 WHERE workspace=? AND id=? RETURNING id",
          )
          .bind(w.id, b.clientId)
          .first();
        if (!row)
          throw new BridgeError("CLIENT_NOT_FOUND", "Client not found.", 404);
        await db
          .prepare(
            "UPDATE bridge_requests SET state='cancelled',finished=? WHERE workspace=? AND client_id=? AND state IN ('queued','running','cancel_requested')",
          )
          .bind(now(), w.id, b.clientId)
          .run();
        return json({ ok: true });
      }
      if (b.action === "cancel")
        return json({ ok: true, data: await cancel(w.id, b.id) });
      throw new BridgeError("UNKNOWN_ACTION", "Use revoke or cancel.");
    }
    if (path === "/api/dashboard/stream") {
      const w = await ownerWorkspace(req);
      let timer: ReturnType<typeof setTimeout>;
      let stopped = false;
      let count = 0;
      let previous = "";
      const enc = new TextEncoder();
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
              const value = await dashboard(w.id);
              if (value.revision !== previous) {
                controller.enqueue(
                  enc.encode("data: " + JSON.stringify(value) + "\n\n"),
                );
                previous = value.revision;
              } else controller.enqueue(enc.encode(": keepalive\n\n"));
              if (++count >= 25) {
                stop();
                return;
              }
            } catch {
              stop();
              return;
            }
            timer = setTimeout(tick, 1500);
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
          "X-Accel-Buffering": "no",
        },
      });
    }
    throw new BridgeError(
      "NOT_FOUND",
      "This endpoint was removed. Use /api/bridge.",
      404,
      { reference: "/.well-known/agent-bridge" },
    );
  } catch (e) {
    const error =
      e instanceof BridgeError
        ? e
        : new BridgeError(
            "INTERNAL_ERROR",
            "The bridge could not complete this request. Retry an idempotent read or check the server logs.",
            500,
          );
    if (error.status === 500) console.error(e);
    return json(
      {
        ok: false,
        protocol: PROTOCOL,
        requestId: correlation,
        error: {
          code: error.code,
          message: error.message,
          retryable: [429, 500, 503].includes(error.status),
        },
        ...error.extra,
      },
      error.status,
    );
  }
}

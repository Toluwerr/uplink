import { createHash, randomUUID } from "node:crypto";
import { database as db } from "../db";
import { BridgeError } from "../errors";
import { q } from "./vendor/tools/_shared/luau";
import {
  catalog,
  executorTools,
  nativeHostTools,
  toolDescriptor,
  toolMap,
} from "./catalog";
import { playbookStore, traceStore } from "./state";
import { semanticIndex } from "./semantic";
import {
  resolveSelection,
  type ClientSelection,
} from "./vendor/domain/client/selection";
import type { RobloxClient } from "./vendor/domain/client/client";
import { ClientId, SessionId, UserId } from "./vendor/domain/shared/ids";
import type {
  LuauOptions,
  ToolContext,
  ToolResult,
} from "./vendor/application/tool/tool";
import type { Logger } from "./vendor/application/ports/logger";

type InternalEval = {
  toolId: string;
  options: LuauOptions & { vmScope: string; nativeHost?: boolean };
  nested: boolean;
};
type Transport = {
  enqueue(workspace: string, body: any, internal: InternalEval): Promise<any>;
  getRun(workspace: string, id: string): Promise<any>;
  cancel(workspace: string, id: string): Promise<any>;
};
const terminal = new Set(["completed", "failed", "cancelled", "expired"]);
const stateKey = Symbol.for("uplink.executor.engine.v1");
type RuntimeState = {
  id: string;
  controllers: Map<string, AbortController>;
  semantics: Map<string, ReturnType<typeof semanticIndex>>;
};
const globals = globalThis as any;
const state: RuntimeState = (globals[stateKey] ??= {
  id: randomUUID(),
  controllers: new Map(),
  semantics: new Map(),
});
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const logger: Logger = Object.fromEntries(
  ["trace", "debug", "info", "warn", "error", "fatal"].map((k) => [
    k,
    () => {},
  ]),
) as unknown as Logger;
logger.child = () => logger;
const decode = (text: string | null, fallback: any = null) =>
  text ? JSON.parse(text) : fallback;
function canonical(value: any): any {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])]),
    );
  return value;
}
function errorData(error: unknown) {
  const e = error as any;
  return {
    code: e?.code ?? "TOOL_FAILED",
    message: e?.message ?? String(error),
    ...(e?.details ? { details: e.details } : {}),
  };
}
function validate(name: string, args: unknown) {
  const tool = toolMap.get(name);
  if (!tool)
    throw new BridgeError(
      "TOOL_NOT_FOUND",
      `No tool named ${name}. Use action=tools to discover names.`,
      404,
    );
  const parsed = tool.input.safeParse(args ?? {});
  if (!parsed.success)
    throw new BridgeError(
      "INVALID_TOOL_ARGUMENTS",
      "Arguments do not match the tool schema.",
      400,
      { issues: parsed.error.issues, schema: toolDescriptor(tool).inputSchema },
    );
  return { tool, input: parsed.data };
}
export function toolDiscovery(body: any) {
  if (body.name) {
    const tool = toolMap.get(body.name);
    if (!tool)
      throw new BridgeError("TOOL_NOT_FOUND", "Unknown tool name", 404);
    return toolDescriptor(tool);
  }
  const cursor = body.cursor ?? 0,
    limit = body.limit ?? 50;
  if (
    !Number.isSafeInteger(cursor) ||
    cursor < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (body.query !== undefined && typeof body.query !== "string") ||
    (body.category !== undefined && typeof body.category !== "string")
  )
    throw new BridgeError(
      "INVALID_ARGUMENT",
      "Use a nonnegative numeric cursor and limit between 1 and 100.",
    );
  return catalog({ ...body, cursor, limit });
}

async function readCall(workspace: string, id: string) {
  const row = await db
    .prepare("SELECT * FROM bridge_tool_calls WHERE workspace=? AND id=?")
    .bind(workspace, id)
    .first<any>();
  if (!row)
    throw new BridgeError(
      "REQUEST_NOT_FOUND",
      "Tool call not found or retained result expired",
      404,
    );
  if (
    !terminal.has(row.state) &&
    (row.heartbeat < Date.now() - 30000 || Date.now() >= row.deadline)
  ) {
    const reason =
      row.heartbeat < Date.now() - 30000 ? "SERVER_RESTARTED" : "TOOL_TIMEOUT";
    state.controllers.get(id)?.abort();
    await db
      .prepare(
        "UPDATE bridge_tool_calls SET state='failed',finished=?,result=? WHERE id=? AND workspace=? AND state='running'",
      )
      .bind(
        Date.now(),
        JSON.stringify({
          isError: true,
          data: {
            error: {
              code: reason,
              message:
                "Execution was interrupted; applied effects may remain. The tool was not replayed.",
            },
          },
        }),
        id,
        workspace,
      )
      .run();
    await db
      .prepare(
        "UPDATE bridge_requests SET state=CASE WHEN state='queued' THEN 'cancelled' ELSE 'cancel_requested' END,finished=CASE WHEN state='queued' THEN ? ELSE finished END WHERE workspace=? AND id IN (SELECT request_id FROM bridge_eval_options WHERE tool_id=?) AND state IN ('queued','running')",
      )
      .bind(Date.now(), workspace, id)
      .run();
    const children = await db.prepare("SELECT id FROM bridge_tool_calls WHERE workspace=? AND parent=? AND state='running'").bind(workspace,id).all<any>();
    for(const child of children.results)await cancelTool(workspace,child.id);
    return readCall(workspace, id);
  }
  return row;
}
function callView(row: any) {
  return {
    id: row.id,
    kind: "tool",
    tool: row.tool,
    clientId: row.client_id,
    agentId: row.agent_id,
    state: row.state,
    created: row.created,
    finished: row.finished,
    pending: !terminal.has(row.state),
    result: decode(row.result),
    next: terminal.has(row.state)
      ? undefined
      : { action: "result", id: row.id, waitMs: 20000 },
  };
}
export async function toolResult(
  workspace: string,
  id: string,
  waitMs = 0,
  signal?: AbortSignal,
) {
  if (!Number.isInteger(waitMs) || waitMs < 0 || waitMs > 20000)
    throw new BridgeError(
      "INVALID_ARGUMENT",
      "waitMs must be between 0 and 20000",
    );
  const until = Date.now() + waitMs;
  let row = await readCall(workspace, id);
  while (!terminal.has(row.state) && Date.now() < until && !signal?.aborted) {
    await pause(Math.min(100, until - Date.now()));
    row = await readCall(workspace, id);
  }
  return callView(row);
}
export async function cancelTool(workspace: string, id: string) {
  await readCall(workspace, id);
  await db
    .prepare(
      "UPDATE bridge_tool_calls SET state='cancelled',finished=?,result=? WHERE workspace=? AND id=? AND state='running'",
    )
    .bind(
      Date.now(),
      JSON.stringify({
        isError: true,
        data: {
          error: {
            code: "CANCELLED",
            message: "Cancelled; applied effects were not reversed.",
          },
        },
      }),
      workspace,
      id,
    )
    .run();
  state.controllers.get(id)?.abort();
  await db
    .prepare(
      "UPDATE bridge_requests SET state=CASE WHEN state='queued' THEN 'cancelled' ELSE 'cancel_requested' END,finished=CASE WHEN state='queued' THEN ? ELSE finished END WHERE workspace=? AND id IN (SELECT request_id FROM bridge_eval_options WHERE tool_id=?) AND state IN ('queued','running')",
    )
    .bind(Date.now(), workspace, id)
    .run();
  const children = await db
    .prepare(
      "SELECT id FROM bridge_tool_calls WHERE workspace=? AND parent=? AND state='running'",
    )
    .bind(workspace, id)
    .all<any>();
  for (const child of children.results) await cancelTool(workspace, child.id);
  return toolResult(workspace, id);
}

async function connected(workspace: string): Promise<RobloxClient[]> {
  const rows = await db
    .prepare(
      "SELECT * FROM bridge_clients WHERE workspace=? AND disabled=0 AND seen>?",
    )
    .bind(workspace, Date.now() - 20000)
    .all<any>();
  return rows.results.map((row) => {
    const info = decode(row.info, {}),
      caps = decode(row.capabilities, {});
    return {
      id: ClientId(row.id),
      userId: typeof info.userId === "number" ? UserId(info.userId) : null,
      username: info.username ?? null,
      displayName: info.displayName ?? row.name,
      gameName: info.experience ?? null,
      placeId: info.placeId ?? null,
      jobId: info.jobId ?? null,
      executor: info.executor ?? null,
      capabilities: Object.keys(caps).filter((k) => caps[k] === true),
      connectedAt: row.created,
    };
  });
}
async function selectionFor(
  workspace: string,
  agentId: string,
): Promise<ClientSelection> {
  const row = await db
    .prepare(
      "SELECT selection FROM bridge_tool_sessions WHERE workspace=? AND agent_id=?",
    )
    .bind(workspace, agentId)
    .first<any>();
  return decode(row?.selection, {});
}
function resolveClient(
  selection: ClientSelection,
  clients: RobloxClient[],
  explicit?: string,
) {
  if (explicit) {
    const matches = clients.filter(
      (c) =>
        c.id === explicit ||
        c.username?.toLowerCase() === explicit.toLowerCase(),
    );
    if (matches.length !== 1)
      throw new BridgeError(
        matches.length ? "SELECT_CLIENT" : "CLIENT_OFFLINE",
        "Use one currently connected client id.",
        409,
      );
    return matches[0];
  }
  const resolved = resolveSelection(selection, clients);
  if (resolved.status !== "resolved")
    throw new BridgeError(
      resolved.status === "ambiguous" ? "SELECT_CLIENT" : "NO_CLIENT",
      "Call list-clients then select-client, or pass clientId.",
      409,
    );
  return resolved.client;
}

export async function submitTool(
  workspace: string,
  body: any,
  transport: Transport,
  nested?: { parent: string; clientId: string },
) {
  if (typeof body.name !== "string" || typeof body.agentId !== "string")
    throw new BridgeError(
      "INVALID_ARGUMENT",
      "Use name, arguments, and the agentId from hello.",
    );
  const { tool, input } = validate(body.name, body.arguments);
  const agent = await db
    .prepare("SELECT * FROM bridge_agents WHERE workspace=? AND id=?")
    .bind(workspace, body.agentId)
    .first<any>();
  if (!agent)
    throw new BridgeError("AGENT_NOT_FOUND", "Connect with hello first", 404);
  const key = body.idempotencyKey ?? null;
  if (
    key !== null &&
    (typeof key !== "string" || !key.length || key.length > 180)
  )
    throw new BridgeError(
      "INVALID_ARGUMENT",
      "Use an idempotencyKey of 1 to 180 characters",
    );
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify(
        canonical([
          body.agentId,
          body.name,
          input,
          body.clientId ?? null,
          nested ?? null,
        ]),
      ),
    )
    .digest("hex");
  if (key) {
    const old = await db
      .prepare(
        "SELECT * FROM bridge_tool_calls WHERE workspace=? AND request_key=?",
      )
      .bind(workspace, key)
      .first<any>();
    if (old) {
      if (old.fingerprint !== fingerprint)
        throw new BridgeError(
          "IDEMPOTENCY_CONFLICT",
          "This key identifies different tool arguments, agent, or target.",
        );
      return {
        ...(await toolResult(workspace, old.id, body.waitMs ?? 0)),
        replayed: true,
      };
    }
  }
  if (
    nested &&
    [
      "script",
      "script-fanout",
      "playbook-run",
      "session-replay",
      "vm-reset",
    ].includes(tool.name)
  )
    throw new BridgeError(
      "SCRIPT_RECURSION",
      "Nested scripts, VM resets, and replay are unavailable inside mcp calls.",
    );
  const stale = await db
    .prepare(
      "SELECT id FROM bridge_tool_calls WHERE workspace=? AND state='running' AND (heartbeat<? OR deadline<?)",
    )
    .bind(workspace, Date.now() - 30000, Date.now())
    .all<any>();
  for (const old of stale.results) await readCall(workspace, old.id);
  const clients = await connected(workspace);
  const selection = await selectionFor(workspace, body.agentId);
  const argumentClient = (input as any)?.client;
  if (
    body.clientId &&
    argumentClient &&
    resolveClient(selection, clients, body.clientId).id !==
      resolveClient(selection, clients, argumentClient).id
  )
    throw new BridgeError(
      "CLIENT_MISMATCH",
      "clientId and arguments.client must identify the same client",
    );
  const override = body.clientId ?? argumentClient;
  if (nested && override && override !== nested.clientId)
    throw new BridgeError(
      "CLIENT_MISMATCH",
      "Nested tool calls stay pinned to their parent client.",
      403,
    );
  const client =
    tool.requiresClient !== false || nested
      ? resolveClient(selection, clients, nested?.clientId ?? override)
      : undefined;
  if (client) {
    const row = await db
      .prepare(
        "SELECT capabilities FROM bridge_clients WHERE workspace=? AND id=?",
      )
      .bind(workspace, client.id)
      .first<any>();
    if (decode(row?.capabilities, {})?.toolRuntime !== true)
      throw new BridgeError(
        "RUNTIME_UPGRADE_REQUIRED",
        "Run the updated public/client.lua snippet before using named tools.",
        409,
      );
  }
  const timeoutMs = body.timeoutMs ?? 180000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 300000)
    throw new BridgeError(
      "INVALID_ARGUMENT",
      "Tool timeoutMs must be between 1000 and 300000",
    );
  if (
    body.waitMs !== undefined &&
    (!Number.isInteger(body.waitMs) || body.waitMs < 0 || body.waitMs > 20000)
  )
    throw new BridgeError(
      "INVALID_ARGUMENT",
      "waitMs must be between 0 and 20000",
    );
  const epochRows = await db
    .prepare(
      "SELECT id,epoch FROM bridge_clients WHERE workspace=? AND disabled=0 AND seen>?",
    )
    .bind(workspace, Date.now() - 20000)
    .all<any>();
  const epochs = Object.fromEntries(
    epochRows.results.map((c) => [c.id, c.epoch]),
  );
  const id = "tool_" + randomUUID(),
    created = Date.now();
  await db
    .prepare(
      "INSERT OR IGNORE INTO bridge_tool_calls(id,workspace,agent_id,client_id,tool,input,state,request_key,fingerprint,created,deadline,runtime,epochs,heartbeat,parent) SELECT ?,?,?,?,?,?,'running',?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM bridge_tool_calls WHERE workspace=? AND state='running')<32",
    )
    .bind(
      id,
      workspace,
      body.agentId,
      client?.id ?? null,
      tool.name,
      JSON.stringify(input),
      key,
      fingerprint,
      created,
      created + timeoutMs,
      state.id,
      JSON.stringify(epochs),
      created,
      nested?.parent ?? null,
      workspace,
    )
    .run();
  const row = await db
    .prepare(
      "SELECT * FROM bridge_tool_calls WHERE workspace=? AND " +
        (key ? "request_key=?" : "id=?"),
    )
    .bind(workspace, key ?? id)
    .first<any>();
  if (!row)
    throw new BridgeError(
      "TOOL_BUSY",
      "At most 32 tool calls may be active per workspace",
      429,
    );
  if (row.fingerprint !== fingerprint)
    throw new BridgeError(
      "IDEMPOTENCY_CONFLICT",
      "This key identifies different work",
    );
  if (row.id === id) {
    const controller = new AbortController();
    state.controllers.set(id, controller);
    void executeCall(
      row,
      agent.name,
      client,
      controller,
      transport,
      !!nested,
    ).catch(console.error);
  }
  return {
    ...(await toolResult(workspace, row.id, body.waitMs ?? 0)),
    replayed: row.id !== id,
  };
}

async function executeCall(
  row: any,
  label: string,
  selected: RobloxClient | undefined,
  controller: AbortController,
  transport: Transport,
  nested: boolean,
) {
  const started = Date.now(),
    workspace = row.workspace,
    agentId = row.agent_id;
  const timer = setTimeout(
    () => controller.abort(),
    Math.max(1, row.deadline - Date.now()),
  );
  timer.unref?.();
  const heartbeat = setInterval(() => {
    void db
      .prepare(
        "UPDATE bridge_tool_calls SET heartbeat=? WHERE workspace=? AND id=? AND state='running'",
      )
      .bind(Date.now(), workspace, row.id)
      .run()
      .catch(() => controller.abort());
    void db
      .prepare("SELECT state FROM bridge_tool_calls WHERE workspace=? AND id=?")
      .bind(workspace, row.id)
      .first<any>()
      .then((r) => {
        if (r?.state !== "running") controller.abort();
      })
      .catch(() => controller.abort());
  }, 5000);
  heartbeat.unref?.();
  let step = 0,
    budget = 2000;
  const jobs = new Set<string>();
  let selection = await selectionFor(workspace, agentId);
  const session = {
    id: SessionId(agentId),
    label,
    get selection() {
      return selection;
    },
    select(value: ClientSelection) {
      selection = value;
      void db
        .prepare(
          "INSERT INTO bridge_tool_sessions(workspace,agent_id,selection) VALUES(?,?,?) ON CONFLICT(workspace,agent_id) DO UPDATE SET selection=excluded.selection",
        )
        .bind(workspace, agentId, JSON.stringify(value))
        .run();
    },
    clear() {
      this.select({});
    },
    resolve() {
      return resolveSelection(selection, roster);
    },
  };
  let roster = await connected(workspace);
  const directory = {
    list: () => roster,
    get: (id: ClientId) => roster.find((c) => c.id === id),
  };
  const traces = traceStore(workspace);
  let semantic = state.semantics.get(workspace);
  if (!semantic) {
    if (state.semantics.size >= 100)
      state.semantics.delete(state.semantics.keys().next().value!);
    semantic = semanticIndex();
    state.semantics.set(workspace, semantic);
  }
  async function runOn(
    clientId: ClientId,
    source: string,
    options: LuauOptions & { nativeHost?: boolean } = {},
  ) {
    if (controller.signal.aborted)
      throw new BridgeError("CANCELLED", "Tool call cancelled or timed out");
    if (--budget < 0)
      throw new BridgeError(
        "BUDGET_EXCEEDED",
        "Tool call exceeded its evaluation budget",
      );
    if (nested && clientId !== selected?.id)
      throw new BridgeError(
        "CLIENT_MISMATCH",
        "Nested calls cannot change client",
        403,
      );
    if (
      options.threadContext !== undefined &&
      (!Number.isInteger(options.threadContext) ||
        options.threadContext < 0 ||
        options.threadContext > 10)
    )
      throw new BridgeError(
        "INVALID_ARGUMENT",
        "threadContext must be an integer from 0 to 10",
      );
    const runtime = await db
      .prepare(
        "SELECT epoch,capabilities,seen,disabled FROM bridge_clients WHERE workspace=? AND id=?",
      )
      .bind(workspace, clientId)
      .first<any>();
    if (!runtime || runtime.disabled || runtime.seen < Date.now() - 20000)
      throw new BridgeError(
        "CLIENT_OFFLINE",
        "Target client disconnected during the tool call",
        409,
      );
    if (decode(row.epochs, {})[clientId] !== runtime.epoch)
      throw new BridgeError(
        "CLIENT_RESTARTED",
        "Client restarted during the tool call; no work was replayed in the new epoch",
        409,
      );
    if (decode(runtime.capabilities, {})?.toolRuntime !== true)
      throw new BridgeError(
        "RUNTIME_UPGRADE_REQUIRED",
        "Update public/client.lua on every target client",
        409,
      );
    const timeoutMs = Math.min(
      options.timeoutMs ?? 60000,
      row.deadline - Date.now(),
    );
    if (timeoutMs < 1000)
      throw new BridgeError("TOOL_TIMEOUT", "Tool deadline elapsed");
    const job = await transport.enqueue(
      workspace,
      {
        clientId,
        agentId,
        code: source,
        label: row.tool,
        idempotencyKey: `${row.id}:${++step}`,
        timeoutMs,
      },
      {
        toolId: row.id,
        options: {
          ...options,
          vmScope: `${agentId}:${decode(row.input, {})?.agent ?? "default"}`,
        },
        nested,
      },
    );
    jobs.add(job.id);
    try {
      while (true) {
        if (controller.signal.aborted)
          throw new BridgeError(
            "CANCELLED",
            "Tool call cancelled or timed out",
          );
        const jobRow = await transport.getRun(workspace, job.id);
        if (terminal.has(jobRow.state)) {
          const result = decode(jobRow.result, {});
          if (jobRow.state !== "completed")
            throw new BridgeError(
              "EXECUTION_FAILED",
              result.error ?? `Evaluation ${jobRow.state}`,
            );
          if (result.truncated)
            throw new BridgeError(
              "RESULT_TRUNCATED",
              "Narrow this query; its result exceeded the transport limit",
            );
          const value = result.values?.[0];
          if (options.scriptToken)
            return {
              result: value?.$type === "nil" ? null : (value ?? null),
              output: result.output ?? [],
            };
          return value?.$type === "nil" ? null : (value ?? null);
        }
        if (Date.now() >= Math.min(row.deadline, jobRow.deadline))
          throw new BridgeError("TOOL_TIMEOUT", "Tool deadline elapsed");
        await pause(75);
      }
    } finally {
      const current = await transport.getRun(workspace, job.id);
      if (!terminal.has(current.state))
        await transport.cancel(workspace, job.id);
      jobs.delete(job.id);
    }
  }
  async function invoke(
    name: string,
    args: unknown,
    depth = 0,
  ): Promise<ToolResult> {
    if (controller.signal.aborted)
      throw new BridgeError("CANCELLED", "Tool call cancelled or timed out");
    if (depth > 16 || --budget < 0)
      throw new BridgeError(
        "BUDGET_EXCEEDED",
        "Tool recursion or invocation budget exceeded",
      );
    const { tool, input } = validate(name, args);
    if (
      nested &&
      [
        "script",
        "script-fanout",
        "playbook-run",
        "session-replay",
        "vm-reset",
      ].includes(name)
    )
      throw new BridgeError(
        "SCRIPT_RECURSION",
        "Nested scripts and replay are unavailable",
      );
    roster = await connected(workspace);
    const override = (input as any)?.client;
    const target = override
      ? resolveClient(selection, roster, override)
      : (selected ??
        (tool.requiresClient !== false
          ? resolveClient(selection, roster)
          : undefined));
    if (nativeHostTools.has(name)) {
      if (!target)
        throw new BridgeError(
          "NO_CLIENT",
          "Select a client before using its native host",
          409,
        );
      const host = await db
        .prepare(
          "SELECT seen FROM bridge_native_hosts WHERE workspace=? AND client_id=? AND epoch=?",
        )
        .bind(workspace, target.id, decode(row.epochs, {})[target.id] ?? "")
        .first<any>();
      if (!host || host.seen < Date.now() - 20000)
        throw new BridgeError(
          "NATIVE_HOST_REQUIRED",
          toolDescriptor(tool).availability.reason,
          409,
        );
      const data: any = await runOn(
        target.id,
        JSON.stringify({ operation: name, arguments: input }),
        { nativeHost: true },
      );
      return { data, isError: !!data?.error };
    }
    const ctx: ToolContext = {
      logger,
      signal: controller.signal,
      client: target,
      clients: directory,
      session,
      runLuau: (source, options) => {
        if (!target)
          throw new BridgeError("NO_CLIENT", "Select a connected client", 409);
        return runOn(target.id, source, options);
      },
      runLuauOn: runOn,
      host: {
        shell: {
          async run() {
            throw new BridgeError(
              "NATIVE_HOST_REQUIRED",
              "Requires a local Windows host relay",
              409,
            );
          },
        },
        fs: {
          allowedRoots: ["executor workspace"],
          async readText(path) {
            if (!target) throw new BridgeError("NO_CLIENT", "Select a client");
            const data: any = await runOn(
              target.id,
              `assert(type(readfile)=="function", "readfile is unavailable")\nreturn readfile(${q(path)})`,
            );
            if (typeof data !== "string")
              throw new Error("readfile did not return text");
            return data;
          },
          async list() {
            throw new BridgeError(
              "NATIVE_HOST_REQUIRED",
              "Use the executor list-files tool",
            );
          },
          async exists() {
            throw new BridgeError(
              "NATIVE_HOST_REQUIRED",
              "Use the executor file-exists tool",
            );
          },
        },
      },
      semantic: semantic!,
      playbooks: playbookStore(workspace),
      sessionLogger: traces,
      tools: {
        list: () =>
          executorTools.map((t) => ({
            ...t,
            requiresClient: t.requiresClient !== false,
            mutatesState: !!t.mutatesState,
          })),
        find: (name) => {
          const t = toolMap.get(name);
          return t
            ? {
                ...t,
                requiresClient: t.requiresClient !== false,
                mutatesState: !!t.mutatesState,
              }
            : null;
        },
      },
      invokeTool: (name, input) => invoke(name, input, depth + 1),
      scripting: {
        baseUrl: "",
        knownTools: executorTools.map((t) => t.name),
        mint(opts) {
          if (nested)
            throw new BridgeError(
              "SCRIPT_RECURSION",
              "Nested scripting is unavailable",
            );
          const client = opts?.clientId ?? target?.id;
          if (!client) throw new BridgeError("NO_CLIENT", "Select a client");
          const token = randomUUID();
          void db
            .prepare(
              "INSERT INTO bridge_script_tokens(token,workspace,agentId,clientId,parent,remaining) VALUES(?,?,?,?,?,?)",
            )
            .bind(
              token,
              workspace,
              agentId,
              client,
              row.id,
              opts?.budget ?? 500,
            )
            .run()
            .catch(() => controller.abort());
          return {
            token,
            dispose: () => {
              void db
                .prepare("DELETE FROM bridge_script_tokens WHERE token=?")
                .bind(token)
                .run()
                .catch(() => {});
            },
          };
        },
      },
    };
    const callStart = Date.now();
    const result = await tool.execute(input, ctx);
    if (depth > 0)
      traces.append(
        {
          seq: 0,
          at: Date.now(),
          sessionId: agentId,
          tool: name,
          input,
          result,
          elapsedMs: Date.now() - callStart,
          ...(target ? { clientId: target.id } : {}),
        },
        label,
      );
    const data = result.data as any;
    return {
      ...result,
      isError:
        !!result.isError ||
        !!(
          data &&
          typeof data === "object" &&
          (data.error || data.result?.error)
        ),
    };
  }
  let result: ToolResult;
  try {
    result = await invoke(row.tool, decode(row.input));
  } catch (error) {
    result = { isError: true, data: { error: errorData(error) } };
  } finally {
    clearTimeout(timer);
    clearInterval(heartbeat);
    await db
      .prepare("DELETE FROM bridge_script_tokens WHERE parent=?")
      .bind(row.id)
      .run();
    state.controllers.delete(row.id);
    for (const id of jobs) await transport.cancel(workspace, id);
  }
  const encoded = JSON.stringify(result);
  if (Buffer.byteLength(encoded) > 4000000)
    result = {
      isError: true,
      data: {
        error: {
          code: "RESULT_TOO_LARGE",
          message: "Narrow the query or use a smaller limit.",
        },
      },
    };
  await db
    .prepare(
      "UPDATE bridge_tool_calls SET state=?,finished=?,result=? WHERE workspace=? AND id=? AND state='running'",
    )
    .bind(
      result.isError ? "failed" : "completed",
      Date.now(),
      JSON.stringify(result),
      workspace,
      row.id,
    )
    .run();
  traces.append(
    {
      seq: 0,
      at: Date.now(),
      sessionId: agentId,
      tool: row.tool,
      input: decode(row.input),
      result,
      elapsedMs: Date.now() - started,
      ...(selected ? { clientId: selected.id } : {}),
    },
    label,
  );
}

export async function runtimeTool(
  workspace: string,
  body: any,
  transport: Transport,
) {
  const auth = await db
    .prepare("SELECT * FROM bridge_script_tokens WHERE token=? AND workspace=?")
    .bind(body.scriptToken ?? "", workspace)
    .first<any>();
  if (!auth || auth.workspace !== workspace || auth.clientId !== body.clientId)
    throw new BridgeError(
      "SCRIPT_TOKEN_INVALID",
      "Script token expired or belongs to another client",
      403,
    );
  const parent = await readCall(workspace, auth.parent);
  const evalRow = await db
    .prepare(
      "SELECT r.id,o.options FROM bridge_requests r JOIN bridge_eval_options o ON o.request_id=r.id WHERE r.workspace=? AND r.id=? AND r.client_id=? AND r.epoch=? AND r.lease=? AND r.state='running' AND o.tool_id=?",
    )
    .bind(
      workspace,
      body.parentRequest,
      body.clientId,
      body.epoch,
      body.lease,
      auth.parent,
    )
    .first<any>();
  if (
    terminal.has(parent.state) ||
    !evalRow ||
    decode(evalRow.options, {})?.scriptToken !== body.scriptToken
  )
    throw new BridgeError(
      "SCRIPT_TOKEN_INVALID",
      "Parent evaluation is no longer active",
      403,
    );
  if (
    typeof body.idempotencyKey !== "string" ||
    !body.idempotencyKey.length ||
    body.idempotencyKey.length > 100
  )
    throw new BridgeError(
      "INVALID_ARGUMENT",
      "Runtime tool calls need a stable per-call idempotencyKey",
    );
  const existingCall = await db
    .prepare(
      "SELECT id FROM bridge_tool_calls WHERE workspace=? AND request_key=?",
    )
    .bind(workspace, `rpc:${evalRow.id}:${body.idempotencyKey}`)
    .first();
  if (!existingCall) {
    const spent = await db
      .prepare(
        "UPDATE bridge_script_tokens SET remaining=remaining-1 WHERE token=? AND workspace=? AND remaining>0 RETURNING remaining",
      )
      .bind(body.scriptToken, workspace)
      .first();
    if (!spent)
      throw new BridgeError(
        "BUDGET_EXCEEDED",
        "Script RPC budget exceeded",
        429,
      );
  }
  return submitTool(
    workspace,
    {
      name: body.name,
      arguments: body.arguments,
      agentId: auth.agentId,
      clientId: auth.clientId,
      idempotencyKey: `rpc:${evalRow.id}:${body.idempotencyKey}`,
      waitMs: body.waitMs ?? 0,
      timeoutMs: Math.max(1000, Math.min(180000, parent.deadline - Date.now())),
    },
    transport,
    { parent: auth.parent, clientId: auth.clientId },
  );
}

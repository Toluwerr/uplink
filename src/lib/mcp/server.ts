// Uplink MCP server core: wires the official MCP TypeScript SDK Server to the
// existing bridge (tool registry + linkStore). One Server + one transport per
// MCP protocol session. Tool calls are namespace-scoped, rate-limited,
// cancellable (notifications/cancelled aborts the SDK-provided signal) and
// never block other sessions (each call waits at most WAIT_MS).

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  InitializeRequestSchema,
  ListToolsRequestSchema,
  PingRequestSchema,
  LATEST_PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
  ErrorCode,
  McpError,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { store } from "@/lib/linkStore";
import { TOOLS, renderToolLua, isServerTool, MissingArgError, findTool } from "@/lib/bridgeTools";
import { WAIT_MS } from "@/lib/linkConfig";
import { mcpStore, MCP_TOOL_RATE_PER_MIN } from "./store";
import { fireCancelCloser } from "./sessions";
import {
  mcpToolsForScopes,
  findMcpTool,
  validateToolArgs,
  MCP_META_TOOLS,
} from "./tools";
import { scopePermits, type BearerAuth } from "./auth";

export const MCP_SERVER_INFO = { name: "Uplink Bridge", version: "1.0.0" } as const;

export const MCP_INSTRUCTIONS =
  "Uplink bridges your Roblox game clients to this server. Use list-authorized-sessions to see the live sessions you may inspect, get-session-status for one session's detail, then call the read-only diagnostic tools. Pass an explicit sid to target a specific session; by default your most recently active session is used. All tools are read-only.";

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function clampText(s: string, max = 4000): string {
  return s.length > max ? s.slice(0, max) + " …[truncated]" : s;
}

/**
 * A tool-execution failure that must surface to the model as an isError
 * result (never fabricated data).
 */
function toolError(message: string, extra?: Record<string, unknown>): CallToolResult {
  const payload = { ok: false, error: message, ...(extra ?? {}) };
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
    isError: true,
  };
}

function toolOk(payload: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
    isError: false,
  };
}

/**
 * Create an SDK Server for one MCP session. `auth` is the resolved bearer
 * context (grant + namespace + scopes); every tool call re-checks permissions.
 */
export function createMcpServer(auth: BearerAuth): Server {
  const server = new Server(MCP_SERVER_INFO, {
    capabilities: { tools: { listChanged: false } },
    instructions: MCP_INSTRUCTIONS,
  });

  // ---- initialize: mirror the SDK's negotiation (client metadata is captured
  // by the /mcp route from the initialize params) ----
  server.setRequestHandler(InitializeRequestSchema, async (request) => {
    const requested = request.params.protocolVersion;
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
      ? requested
      : LATEST_PROTOCOL_VERSION;
    return {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: MCP_SERVER_INFO,
      instructions: MCP_INSTRUCTIONS,
    };
  });

  // ---- ping (servers MUST answer) ----
  server.setRequestHandler(PingRequestSchema, async () => ({}) as never);

  // ---- tools/list: derived from the shared registry, scoped by grant ----
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: mcpToolsForScopes(auth.scopes).map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: t.annotations,
    })),
  }));

  // ---- tools/call ----
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const t0 = Date.now();
    const name = String(request.params.name ?? "");
    const mcpSession = mcpStore.getSession(extra.sessionId ?? "");
    const clientLabel = mcpSession?.clientName ?? auth.grantClientName;

    if (!mcpSession || mcpSession.closedAt !== null) {
      throw new McpError(ErrorCode.InvalidRequest, "session is closed; re-initialize");
    }
    mcpStore.touchSession(mcpSession.id);

    // rate limit per grant
    if (!mcpStore.rateAllow(`grant:${auth.grantId}`, MCP_TOOL_RATE_PER_MIN)) {
      mcpStore.logAudit("rate-limit", clientLabel, auth.grantId, `tool ${name} rate limited`, "error");
      return toolError("rate limit exceeded for this authorization; retry in a minute");
    }

    // unknown tool / not exposed via MCP / not in scope -> protocol error
    const mcpTool = findMcpTool(name, auth.scopes);
    if (!mcpTool) {
      throw new McpError(
        ErrorCode.InvalidParams,
        `unknown tool or tool not permitted for this authorization: ${name}`,
      );
    }

    // ---- MCP meta tools (bridge session discovery) ----
    if (MCP_META_TOOLS.includes(name as (typeof MCP_META_TOOLS)[number])) {
      if (name === "list-authorized-sessions") {
        const value = store.listSessionsValue(auth.namespace);
        mcpStore.toolStart(mcpSession.id);
        try {
          return toolOk({
            ok: true,
            tool: name,
            value,
            roundTripMs: Date.now() - t0,
          });
        } finally {
          mcpStore.toolEnd(mcpSession.id, true, Date.now() - t0);
        }
      }
      // get-session-status
      const v = validateToolArgs(
        { name, group: "", desc: "", params: [] },
        request.params.arguments,
      );
      if (!v.ok) throw new McpError(ErrorCode.InvalidParams, v.error);
      if (!v.sid) throw new McpError(ErrorCode.InvalidParams, 'missing required argument "sid"');
      const status = store.sessionStatusFor(auth.namespace, String(v.sid));
      mcpStore.toolStart(mcpSession.id);
      try {
        if (!status)
          return toolError("no such session in your authorized sessions", {
            tool: name,
            sid: v.sid,
          });
        return toolOk({ ok: true, tool: name, value: status, roundTripMs: Date.now() - t0 });
      } finally {
        mcpStore.toolEnd(mcpSession.id, status !== null, Date.now() - t0);
      }
    }

    // ---- registry tools (server-side + client tools) ----
    const def = findTool(name);
    if (!def) throw new McpError(ErrorCode.InvalidParams, `unknown tool ${name}`);

    // per-call permission check (scope may have changed via a refreshed token)
    if (!scopePermits(auth.scopes, name)) {
      mcpStore.logAudit("tool", clientLabel, auth.grantId, `${name} denied (scope)`, "error");
      throw new McpError(ErrorCode.InvalidParams, `tool not permitted for this authorization: ${name}`);
    }

    const v = validateToolArgs(def, request.params.arguments);
    if (!v.ok) throw new McpError(ErrorCode.InvalidParams, v.error);

    // server-side tools answer instantly
    if (isServerTool(name)) {
      const value =
        name === "list-sessions"
          ? store.listSessionsValue(auth.namespace)
          : store.trafficValue(auth.namespace, v.args);
      mcpStore.logAudit("tool", clientLabel, auth.grantId, `${name} ok (server-side)`);
      mcpStore.toolStart(mcpSession.id);
      try {
        return toolOk({ ok: true, tool: name, value, roundTripMs: 0, cmdId: null });
      } finally {
        mcpStore.toolEnd(mcpSession.id, true, 0);
      }
    }

    // client tools: render the SAME registry payload, enqueue, wait for the daemon
    let code: string;
    try {
      code = renderToolLua(name, v.args);
    } catch (e) {
      if (e instanceof MissingArgError)
        throw new McpError(ErrorCode.InvalidParams, `missing required argument ${e.arg}`);
      throw e;
    }

    const cmd = store.enqueueForOwner(auth.namespace, name, code, v.sid);
    if (!cmd) {
      const msg =
        "no game client connected in the authorized sessions; the user must run their executor daemon (the session appears in list-authorized-sessions once it connects)";
      store.pushActivity(auth.namespace, {
        kind: "tool",
        label: name,
        status: "error",
        detail: `[mcp:${clientLabel}] ${msg}`,
      });
      mcpStore.logAudit("tool", clientLabel, auth.grantId, `${name} no client`, "error");
      mcpStore.toolStart(mcpSession.id);
      mcpStore.toolEnd(mcpSession.id, false, Date.now() - t0);
      return toolError(msg, { tool: name });
    }

    if (!mcpStore.toolStart(mcpSession.id)) {
      return toolError("too many concurrent tool calls on this connection; wait for in-flight calls to finish", {
        tool: name,
      });
    }

    store.pushActivity(auth.namespace, {
      id: `m-${cmd.id}`,
      kind: "tool",
      label: name,
      status: "running",
      detail: `[mcp:${clientLabel}]`,
      t: cmd.queuedAt,
    });

    try {
      const deadline = t0 + WAIT_MS;
      for (;;) {
        await sleep(150);
        if (extra.signal.aborted) {
          // the daemon may still deliver this result; the MCP client opted out.
          // The SDK drops the response for aborted requests, so the route-side
          // cancel closer delivers the -32800 error (and resolves the HTTP POST).
          fireCancelCloser(extra.sessionId, extra.requestId);
          store.patchActivity(`m-${cmd.id}`, "error", Date.now() - t0, `[mcp:${clientLabel}] cancelled by client`);
          mcpStore.logAudit("tool", clientLabel, auth.grantId, `${name} cancelled`, "error");
          // -32800 = RequestCancelled (MCP spec), not in the SDK enum
          throw new McpError(-32800 as unknown as ErrorCode, "request cancelled by client");
        }
        const c = store.getCmd(cmd.id);
        if (c && c.status === "done") {
          const ms = Date.now() - t0;
          const ok = c.ok === true;
          store.patchActivity(
            `m-${cmd.id}`,
            ok ? "ok" : "error",
            ms,
            `[mcp:${clientLabel}] ${ok ? clampText(String(c.value ?? "null"), 90) : clampText(String(c.errorText ?? "error"), 90)}`,
          );
          mcpStore.logAudit(
            "tool",
            clientLabel,
            auth.grantId,
            `${name} ${ok ? "ok" : "error"} ${ms}ms`,
            ok ? "ok" : "error",
          );
          if (ok) {
            return toolOk({
              ok: true,
              tool: name,
              value: c.value ?? "null",
              roundTripMs: ms,
              cmdId: cmd.id,
              sid: cmd.targetSid,
            });
          }
          return toolError(String(c.errorText ?? "error"), {
            tool: name,
            roundTripMs: ms,
            cmdId: cmd.id,
            sid: cmd.targetSid,
          });
        }
        if (Date.now() >= deadline) break;
      }
      const ms = Date.now() - t0;
      const msg = "game client did not answer in time; the session may have disconnected";
      store.patchActivity(`m-${cmd.id}`, "error", ms, `[mcp:${clientLabel}] ${msg}`);
      mcpStore.logAudit("tool", clientLabel, auth.grantId, `${name} timeout`, "error");
      return toolError(msg, { tool: name, roundTripMs: ms, cmdId: cmd.id, sid: cmd.targetSid });
    } finally {
      mcpStore.toolEnd(mcpSession.id, true, Date.now() - t0);
    }
  });

  return server;
}

/** Registry summary for docs/tests: what MCP exposes vs excludes. */
export function mcpToolSummary(): { exposed: string[]; excluded: string[] } {
  const both = mcpToolsForScopes(["sessions:read", "diagnostics:read"]);
  const exposed = both.filter((t) => t._registry).map((t) => t.name);
  const excluded = TOOLS.map((t) => t.name).filter((n) => !both.some((m) => m.name === n));
  return { exposed, excluded };
}

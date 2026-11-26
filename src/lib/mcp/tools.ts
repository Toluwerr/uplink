// MCP tool exposure layer. The single source of truth for tools is the
// EXISTING registry (src/lib/bridgeTools.ts, generated from tools.json).
// This module derives MCP tool definitions (name, description, JSON Schema)
// from that registry at runtime, so any registry change is picked up
// automatically - no duplicated tool implementations.
//
// EXPOSURE POLICY (per the MCP integration requirements):
// - Only read-only inspection / diagnostic tools are exposed over MCP.
// - Arbitrary code execution (execute-lua), mutating tools (set-properties,
//   fire-remote, invoke-remote, teleport, send-chat, set-character, anti-afk,
//   interact, rejoin, leave) are NOT available through MCP at all.
// - Every exposed tool carries readOnlyHint: true (MCP tool annotations).
// - Scopes gate the exposed set further; permissions are checked per call.

import { TOOLS, type ToolDef } from "@/lib/bridgeTools";
import type { McpScope } from "./store";

/** Tools deliberately excluded from the MCP surface (privileged/mutating). */
export const MCP_EXCLUDED_TOOLS: ReadonlySet<string> = new Set([
  "execute-lua", // arbitrary code execution
  "set-properties", // writes instance properties
  "fire-remote", // fires RemoteEvents (side effects)
  "invoke-remote", // invokes RemoteFunctions (side effects)
  "teleport", // moves the character
  "send-chat", // sends chat as the player
  "set-character", // mutates character stats
  "anti-afk", // toggles client behavior
  "interact", // triggers prompts/clickdetectors
  "rejoin", // lifecycle control
  "leave", // lifecycle control
]);

/** MCP-only meta tools (session discovery for the authorized namespace). */
export const MCP_META_TOOLS = ["list-authorized-sessions", "get-session-status"] as const;

export const MCP_SCOPES: Array<{
  id: McpScope;
  label: string;
  description: string;
  tools: string[];
  default: boolean;
}> = [
  {
    id: "sessions:read",
    label: "Sessions (read)",
    description: "List your bridge sessions and read their live status.",
    tools: ["list-authorized-sessions", "get-session-status", "list-sessions", "remote-traffic"],
    default: true,
  },
  {
    id: "diagnostics:read",
    label: "Game diagnostics (read-only)",
    description:
      "Read-only inspection of the connected game client: game info, players, datamodel, remotes inventory, decompiled scripts, console output.",
    tools: [
      "get-client",
      "console-logs",
      "get-game",
      "get-players",
      "get-player",
      "list-nearby-players",
      "raycast-camera",
      "list-sounds",
      "list-animations",
      "find-instances",
      "get-instance",
      "get-children",
      "list-remotes",
      "decompile-script",
      "script-grep",
    ],
    default: true,
  },
];

export function scopeToolIds(scopes: McpScope[]): Set<string> {
  const ids = new Set<string>();
  for (const s of MCP_SCOPES) if (scopes.includes(s.id)) s.tools.forEach((t) => ids.add(t));
  return ids;
}

export function knownScopes(list: string[]): McpScope[] {
  const valid = MCP_SCOPES.map((s) => s.id) as string[];
  return list.filter((s): s is McpScope => valid.includes(s));
}

export type McpToolDef = {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required: string[];
  };
  annotations: { readOnlyHint: true };
  _registry: boolean; // derived from the bridge registry (vs MCP meta tool)
};

const SID_PARAM = {
  type: "string",
  description:
    "Optional target session id (sid) from list-authorized-sessions. Defaults to your most recently active session.",
};

function jsonTypeFor(t: string): string {
  switch (t) {
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "array":
      return "array";
    case "object":
      return "object";
    default:
      return "string";
  }
}

/** Build the MCP tool definition for a registry tool. */
export function registryToolToMcp(def: ToolDef): McpToolDef {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const p of def.params) {
    const prop: Record<string, unknown> = { type: jsonTypeFor(p.type) };
    if (p.default !== undefined) {
      // only include defaults that survive JSON
      if (typeof p.default === "number" && Number.isFinite(p.default)) prop.default = p.default;
      else if (typeof p.default === "boolean") prop.default = p.default;
      else if (typeof p.default === "string") prop.default = p.default;
    }
    properties[p.name] = prop;
    if (p.required) required.push(p.name);
  }
  properties.sid = SID_PARAM; // MCP-layer routing param
  return {
    name: def.name,
    description: def.desc,
    inputSchema: { type: "object", properties, required },
    annotations: { readOnlyHint: true },
    _registry: true,
  };
}

function metaToolDef(name: string, description: string, props: Record<string, unknown>, req: string[]): McpToolDef {
  return {
    name,
    description,
    inputSchema: { type: "object", properties: props, required: req },
    annotations: { readOnlyHint: true },
    _registry: false,
  };
}

export const MCP_META_TOOL_DEFS: McpToolDef[] = [
  metaToolDef(
    "list-authorized-sessions",
    "List the bridge game-client sessions this authorization can see (only the sessions linked to the authorizing user's token namespace), with player, place, executor and live status.",
    {},
    [],
  ),
  metaToolDef(
    "get-session-status",
    "Detailed live status of one bridge session by sid: player, place, uptime, heartbeats, commands completed, last known state.",
    { sid: { type: "string", description: "Session id from list-authorized-sessions" } },
    ["sid"],
  ),
];

/** The MCP tools a given scope set exposes (registry-derived + meta). */
export function mcpToolsForScopes(scopes: McpScope[]): McpToolDef[] {
  const allowed = scopeToolIds(scopes);
  const fromRegistry = TOOLS.filter(
    (t) => !MCP_EXCLUDED_TOOLS.has(t.name) && allowed.has(t.name),
  ).map(registryToolToMcp);
  const meta = MCP_META_TOOL_DEFS.filter((t) => allowed.has(t.name));
  return [...meta, ...fromRegistry];
}

export function findMcpTool(name: string, scopes: McpScope[]): McpToolDef | undefined {
  return mcpToolsForScopes(scopes).find((t) => t.name === name);
}

// ---------- input validation (strict: external AI input is untrusted) ----------

export type ValidationOk = { ok: true; args: Record<string, unknown>; sid?: string };
export type ValidationErr = { ok: false; error: string };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Validate a tools/call arguments object against the registry definition.
 * - unknown properties are rejected
 * - types are checked strictly (no coercion)
 * - `sid` is extracted as the MCP-layer routing param
 */
export function validateToolArgs(
  def: ToolDef,
  raw: unknown,
): ValidationOk | ValidationErr {
  if (raw === undefined || raw === null) raw = {};
  if (!isPlainObject(raw)) return { ok: false, error: "arguments must be a JSON object" };
  const args: Record<string, unknown> = {};
  let sid: string | undefined;
  for (const [k, v] of Object.entries(raw)) {
    if (k === "sid") {
      if (typeof v !== "string" || v.length === 0 || v.length > 128)
        return { ok: false, error: "sid must be a non-empty string" };
      sid = v;
      continue;
    }
    const p = def.params.find((x) => x.name === k);
    if (!p)
      return {
        ok: false,
        error: `unknown argument "${k}"; valid arguments: ${def.params.map((x) => x.name).join(", ") || "(none)"}`,
      };
    const want = jsonTypeFor(p.type);
    const got = Array.isArray(v) ? "array" : typeof v;
    if (got !== want) {
      if (!(want === "object" && v === null))
        return { ok: false, error: `argument "${k}" must be of type ${want}` };
    }
    if (want === "string" && typeof v === "string" && v.length > 100_000)
      return { ok: false, error: `argument "${k}" exceeds the 100000 character limit` };
    if (want === "number" && typeof v === "number" && !Number.isFinite(v))
      return { ok: false, error: `argument "${k}" must be a finite number` };
    args[k] = v;
  }
  for (const p of def.params) {
    if (p.required && !(p.name in args))
      return { ok: false, error: `missing required argument "${p.name}"` };
  }
  return { ok: true, args, sid };
}

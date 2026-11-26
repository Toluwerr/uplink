// Shared MCP session registry: the live transports keyed by MCP session id.
// Lives on globalThis (HMR-safe). Both the /mcp endpoint and the dashboard
// admin route use it - the dashboard can terminate live AI connections.

import type { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { mcpStore } from "./store";

export type McpSessionEntry = {
  transport: WebStandardStreamableHTTPServerTransport;
  server: Server;
};

const g = globalThis as unknown as {
  __uplinkMcpTransports?: Map<string, McpSessionEntry>;
};
export const mcpTransports: Map<string, McpSessionEntry> =
  g.__uplinkMcpTransports ?? (g.__uplinkMcpTransports = new Map());

/** Terminate a live MCP session (dashboard "disconnect" / grant revocation). */
export async function terminateMcpSession(sessionId: string, reason: string): Promise<void> {
  const entry = mcpTransports.get(sessionId);
  mcpTransports.delete(sessionId);
  mcpStore.closeSession(sessionId, reason);
  if (entry) {
    try {
      await entry.transport.close();
    } catch {
      // transport already closed - fine
    }
  }
}

/** Terminate every live session belonging to a grant. */
export async function terminateGrantSessions(grantId: string, reason: string): Promise<void> {
  const ids: string[] = [];
  for (const s of mcpStore.sessions.values()) {
    if (s.grantId === grantId && s.closedAt === null) ids.push(s.id);
  }
  await Promise.all(ids.map((id) => terminateMcpSession(id, reason)));
}

// ---------------------------------------------------------------------------
// Cancellation plumbing.
//
// The official SDK, per MCP semantics, does NOT send a JSON-RPC response for a
// request that was cancelled via notifications/cancelled - which leaves the
// HTTP POST hanging in JSON-response mode. To keep connections tidy, the /mcp
// route registers a "cancel closer" per request id: when a tool handler
// observes the abort, the closer delivers the -32800 error through the
// transport (resolving the pending HTTP response) instead of leaving it open.

type CancelCloser = () => void;

const cg = globalThis as unknown as {
  __uplinkMcpCancelClosers?: Map<string, CancelCloser>;
};
const cancelClosers: Map<string, CancelCloser> =
  cg.__uplinkMcpCancelClosers ?? (cg.__uplinkMcpCancelClosers = new Map());

export function cancelKey(sessionId: string, requestId: unknown): string {
  return `${sessionId}|${String(requestId)}`;
}

export function registerCancelCloser(sessionId: string, requestId: unknown, closer: CancelCloser): void {
  cancelClosers.set(cancelKey(sessionId, requestId), closer);
}

export function clearCancelClosers(sessionId: string, requestIds: unknown[]): void {
  for (const id of requestIds) cancelClosers.delete(cancelKey(sessionId, id));
}

/** Called by tool handlers when they observe the client's cancellation. */
export function fireCancelCloser(sessionId: string | undefined, requestId: unknown): void {
  if (!sessionId) return;
  const closer = cancelClosers.get(cancelKey(sessionId, requestId));
  if (closer) {
    cancelClosers.delete(cancelKey(sessionId, requestId));
    try {
      closer();
    } catch {
      // the transport may already be gone - nothing to deliver
    }
  }
}

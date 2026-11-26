// Uplink MCP store: OAuth clients, grants, tokens, codes, MCP sessions,
// rate limits and a sanitized audit log. globalThis singleton so every route
// handler shares one brain across hot reloads (same pattern as linkStore).
//
// SECURITY NOTES
// - Access/refresh/code/secret values are never written to the audit log.
// - Everything is in memory (consistent with the bridge's stateless model):
//   a server restart clears OAuth state - clients re-register and re-authorize.
// - Codes are single-use and PKCE-bound; replaying one is rejected.

import { randomBytes, timingSafeEqual } from "node:crypto";

export const MCP_ACCESS_TTL_MS =
  Number(process.env.UPLINK_MCP_ACCESS_TTL_SEC || 3600) * 1000;
export const MCP_REFRESH_TTL_MS =
  Number(process.env.UPLINK_MCP_REFRESH_TTL_SEC || 60 * 60 * 24 * 30) * 1000;
export const MCP_CODE_TTL_MS = 60 * 1000; // authorization code lifetime (single use)
export const MCP_AUTHREQ_TTL_MS = 10 * 60 * 1000; // pending authorize request lifetime
export const MCP_SESSION_IDLE_MS =
  Number(process.env.UPLINK_MCP_SESSION_IDLE_SEC || 3600) * 1000;
export const MCP_TOOL_RATE_PER_MIN = Number(process.env.UPLINK_MCP_TOOL_RATE_PER_MIN || 60);
export const MCP_AUTH_RATE_PER_MIN = Number(process.env.UPLINK_MCP_AUTH_RATE_PER_MIN || 20);
export const MCP_MAX_INFLIGHT_PER_SESSION = 5;
export const MCP_MAX_AUDIT = 200;

export type McpScope = "sessions:read" | "diagnostics:read";

export type McpClient = {
  id: string;
  name: string;
  redirectUris: string[];
  createdAt: number;
};

/** A pending authorization request (params stored server-side, tamper-proof). */
export type McpAuthRequest = {
  id: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  scopes: McpScope[];
  state: string;
  resource: string;
  createdAt: number;
  expiresAt: number;
};

export type McpCode = {
  code: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: McpScope[];
  /** The bridge token namespace the user linked this client to. */
  namespace: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
};

export type McpGrant = {
  id: string;
  clientId: string;
  clientName: string;
  namespace: string;
  scopes: McpScope[];
  createdAt: number;
  lastUsedAt: number;
  revokedAt: number | null;
};

export type McpAccessToken = {
  token: string;
  grantId: string;
  scopes: McpScope[];
  exp: number;
};

export type McpRefreshToken = {
  token: string;
  grantId: string;
  exp: number;
};

export type McpSessionStats = {
  active: number;
  completed: number;
  failed: number;
  totalMs: number;
  count: number;
};

/** One MCP protocol session (one initialize). Distinct from bridge sessions. */
export type McpSession = {
  id: string;
  grantId: string;
  namespace: string;
  clientName: string;
  clientVersion: string;
  protocolVersion: string;
  connectedAt: number;
  lastActivityAt: number;
  closedAt: number | null;
  requests: McpSessionStats;
};

export type McpAuditKind =
  | "client-registered"
  | "authorize-request"
  | "authorize-ok"
  | "authorize-deny"
  | "token-issue"
  | "token-refresh"
  | "token-revoke"
  | "grant-revoke"
  | "session-open"
  | "session-close"
  | "tool"
  | "auth-fail"
  | "rate-limit";

export type McpAuditEntry = {
  t: number;
  kind: McpAuditKind;
  clientName: string;
  grantId: string | null;
  detail: string;
  status: "ok" | "error";
};

export function randomToken(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString("base64url")}`;
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

class McpStore {
  clients = new Map<string, McpClient>();
  authRequests = new Map<string, McpAuthRequest>();
  codes = new Map<string, McpCode>();
  grants = new Map<string, McpGrant>();
  accessTokens = new Map<string, McpAccessToken>();
  refreshTokens = new Map<string, McpRefreshToken>();
  sessions = new Map<string, McpSession>();
  audit: McpAuditEntry[] = [];
  private rateBuckets = new Map<string, number[]>();

  // ---------- audit ----------

  logAudit(
    kind: McpAuditKind,
    clientName: string,
    grantId: string | null,
    detail: string,
    status: "ok" | "error" = "ok",
  ): void {
    this.audit.push({ t: Date.now(), kind, clientName, grantId, detail, status });
    if (this.audit.length > MCP_MAX_AUDIT)
      this.audit.splice(0, this.audit.length - MCP_MAX_AUDIT);
  }

  // ---------- rate limiting ----------

  /** Sliding-window rate check. Returns true when the action is allowed. */
  rateAllow(key: string, perMinute: number): boolean {
    const now = Date.now();
    const windowStart = now - 60_000;
    const bucket = this.rateBuckets.get(key) ?? [];
    while (bucket.length > 0 && bucket[0] < windowStart) bucket.shift();
    if (bucket.length >= perMinute) {
      this.rateBuckets.set(key, bucket);
      return false;
    }
    bucket.push(now);
    this.rateBuckets.set(key, bucket);
    return true;
  }

  // ---------- OAuth clients (RFC 7591 dynamic registration) ----------

  registerClient(name: string, redirectUris: string[]): McpClient {
    const client: McpClient = {
      id: randomToken("mcpcli"),
      name: name || "Unnamed MCP client",
      redirectUris,
      createdAt: Date.now(),
    };
    this.clients.set(client.id, client);
    this.logAudit("client-registered", client.name, null, `${redirectUris.length} redirect URI(s)`);
    return client;
  }

  getClient(id: string): McpClient | undefined {
    return this.clients.get(id);
  }

  // ---------- authorization requests ----------

  createAuthRequest(p: {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    scopes: McpScope[];
    state: string;
    resource: string;
  }): McpAuthRequest {
    const req: McpAuthRequest = {
      id: randomToken("mcpr"),
      clientId: p.clientId,
      redirectUri: p.redirectUri,
      codeChallenge: p.codeChallenge,
      codeChallengeMethod: "S256",
      scopes: p.scopes,
      state: p.state,
      resource: p.resource,
      createdAt: Date.now(),
      expiresAt: Date.now() + MCP_AUTHREQ_TTL_MS,
    };
    this.authRequests.set(req.id, req);
    return req;
  }

  getAuthRequest(id: string): McpAuthRequest | undefined {
    const r = this.authRequests.get(id);
    if (!r) return undefined;
    if (Date.now() > r.expiresAt) {
      this.authRequests.delete(id);
      return undefined;
    }
    return r;
  }

  // ---------- codes ----------

  issueCode(req: McpAuthRequest, namespace: string): McpCode {
    const code: McpCode = {
      code: randomToken("mcpc"),
      clientId: req.clientId,
      redirectUri: req.redirectUri,
      codeChallenge: req.codeChallenge,
      scopes: req.scopes,
      namespace,
      createdAt: Date.now(),
      expiresAt: Date.now() + MCP_CODE_TTL_MS,
      used: false,
    };
    this.codes.set(code.code, code);
    this.authRequests.delete(req.id);
    return code;
  }

  /** Single-use: consumes the code or returns null (expired/used/unknown). */
  takeCode(codeValue: string): McpCode | null {
    const c = this.codes.get(codeValue);
    if (!c) return null;
    if (c.used || Date.now() > c.expiresAt) {
      this.codes.delete(c.code);
      return null;
    }
    return c;
  }

  // ---------- grants + tokens ----------

  createGrant(client: McpClient, namespace: string, scopes: McpScope[]): McpGrant {
    // one live grant per (client, namespace): refresh existing instead of piling up
    for (const g of this.grants.values()) {
      if (
        g.clientId === client.id &&
        g.namespace === namespace &&
        g.revokedAt === null
      ) {
        g.scopes = scopes;
        g.lastUsedAt = Date.now();
        return g;
      }
    }
    const grant: McpGrant = {
      id: randomToken("mcpg"),
      clientId: client.id,
      clientName: client.name,
      namespace,
      scopes,
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
      revokedAt: null,
    };
    this.grants.set(grant.id, grant);
    return grant;
  }

  getGrant(id: string): McpGrant | undefined {
    return this.grants.get(id);
  }

  grantsForNamespace(namespace: string): McpGrant[] {
    return [...this.grants.values()].filter((g) => g.namespace === namespace);
  }

  issueTokens(grant: McpGrant): { accessToken: string; refreshToken: string; expiresIn: number } {
    const at = randomToken("mcpat");
    const rt = randomToken("mcprt");
    this.accessTokens.set(at, {
      token: at,
      grantId: grant.id,
      scopes: [...grant.scopes],
      exp: Date.now() + MCP_ACCESS_TTL_MS,
    });
    this.refreshTokens.set(rt, {
      token: rt,
      grantId: grant.id,
      exp: Date.now() + MCP_REFRESH_TTL_MS,
    });
    grant.lastUsedAt = Date.now();
    return { accessToken: at, refreshToken: rt, expiresIn: Math.floor(MCP_ACCESS_TTL_MS / 1000) };
  }

  resolveAccessToken(token: string): McpAccessToken | null {
    const at = this.accessTokens.get(token);
    if (!at) return null;
    if (at.exp < Date.now()) {
      this.accessTokens.delete(token);
      return null;
    }
    const grant = this.grants.get(at.grantId);
    if (!grant || grant.revokedAt !== null) return null;
    return at;
  }

  refreshAccessToken(refreshToken: string): { accessToken: string; expiresIn: number } | null {
    const rt = this.refreshTokens.get(refreshToken);
    if (!rt || rt.exp < Date.now()) return null;
    const grant = this.grants.get(rt.grantId);
    if (!grant || grant.revokedAt !== null) return null;
    const at = randomToken("mcpat");
    this.accessTokens.set(at, {
      token: at,
      grantId: grant.id,
      scopes: [...grant.scopes],
      exp: Date.now() + MCP_ACCESS_TTL_MS,
    });
    grant.lastUsedAt = Date.now();
    return { accessToken: at, expiresIn: Math.floor(MCP_ACCESS_TTL_MS / 1000) };
  }

  /** RFC 7009: revoke a token (access or refresh). Unknown tokens are 200 (no leak). */
  revokeToken(token: string): void {
    const at = this.accessTokens.get(token);
    if (at) {
      this.accessTokens.delete(token);
      this.logAudit("token-revoke", "", at.grantId, "access token revoked");
      return;
    }
    const rt = this.refreshTokens.get(token);
    if (rt) {
      this.refreshTokens.delete(token);
      this.logAudit("token-revoke", "", rt.grantId, "refresh token revoked");
    }
  }

  /** Revoke a whole grant: tokens die, live MCP sessions die with it. */
  revokeGrant(grantId: string): void {
    const grant = this.grants.get(grantId);
    if (!grant || grant.revokedAt !== null) return;
    grant.revokedAt = Date.now();
    for (const [k, at] of this.accessTokens) if (at.grantId === grantId) this.accessTokens.delete(k);
    for (const [k, rt] of this.refreshTokens) if (rt.grantId === grantId) this.refreshTokens.delete(k);
    for (const s of this.sessions.values()) {
      if (s.grantId === grantId && s.closedAt === null) s.closedAt = Date.now();
    }
    this.logAudit("grant-revoke", grant.clientName, grant.id, "grant revoked");
  }

  // ---------- MCP protocol sessions ----------

  openSession(p: {
    id: string;
    grantId: string;
    namespace: string;
    clientName: string;
    clientVersion: string;
    protocolVersion: string;
  }): McpSession {
    const s: McpSession = {
      ...p,
      connectedAt: Date.now(),
      lastActivityAt: Date.now(),
      closedAt: null,
      requests: { active: 0, completed: 0, failed: 0, totalMs: 0, count: 0 },
    };
    this.sessions.set(s.id, s);
    this.logAudit("session-open", p.clientName, p.grantId, `session ${p.id.slice(0, 12)} opened`);
    return s;
  }

  getSession(id: string): McpSession | undefined {
    return this.sessions.get(id);
  }

  touchSession(id: string): void {
    const s = this.sessions.get(id);
    if (s) s.lastActivityAt = Date.now();
  }

  closeSession(id: string, reason: string): void {
    const s = this.sessions.get(id);
    if (!s || s.closedAt !== null) return;
    s.closedAt = Date.now();
    this.logAudit("session-close", s.clientName, s.grantId, `session closed (${reason})`);
  }

  toolStart(sessionId: string): boolean {
    const s = this.sessions.get(sessionId);
    if (!s || s.closedAt !== null) return false;
    if (s.requests.active >= MCP_MAX_INFLIGHT_PER_SESSION) return false;
    s.requests.active += 1;
    return true;
  }

  toolEnd(sessionId: string, ok: boolean, ms: number): void {
    const s = this.sessions.get(sessionId);
    if (!s) return;
    s.requests.active = Math.max(0, s.requests.active - 1);
    s.requests.count += 1;
    s.requests.totalMs += ms;
    if (ok) s.requests.completed += 1;
    else s.requests.failed += 1;
  }

  // ---------- gc + reads ----------

  sweep(): void {
    const now = Date.now();
    for (const [k, c] of this.codes) if (c.expiresAt < now) this.codes.delete(k);
    for (const [k, r] of this.authRequests) if (r.expiresAt < now) this.authRequests.delete(k);
    for (const [k, at] of this.accessTokens) if (at.exp < now) this.accessTokens.delete(k);
    for (const [k, rt] of this.refreshTokens) if (rt.exp < now) this.refreshTokens.delete(k);
    for (const [k, s] of this.sessions) {
      if (s.closedAt === null && now - s.lastActivityAt > MCP_SESSION_IDLE_MS) {
        s.closedAt = now;
      }
    }
  }

  statusFor(namespace: string, ownerView: boolean): Record<string, unknown> {
    this.sweep();
    const now = Date.now();
    const scope = (g: McpGrant) => ownerView || g.namespace === namespace;
    const grants = [...this.grants.values()]
      .filter(scope)
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
      .map((g) => ({
        id: g.id,
        clientName: g.clientName,
        scopes: g.scopes,
        createdAt: g.createdAt,
        lastUsedAt: g.lastUsedAt,
        revoked: g.revokedAt !== null,
      }));
    const grantIds = new Set([...this.grants.values()].filter(scope).map((g) => g.id));
    const connections = [...this.sessions.values()]
      .filter((s) => grantIds.has(s.grantId))
      .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
      .map((s) => ({
        id: s.id,
        clientName: s.clientName,
        clientVersion: s.clientVersion,
        protocolVersion: s.protocolVersion,
        connectedAt: s.connectedAt,
        lastActivityAt: s.lastActivityAt,
        connectedSec: Math.round((now - s.connectedAt) / 1000),
        idleSec: Math.round((now - s.lastActivityAt) / 1000),
        state: s.closedAt !== null ? "disconnected" : "connected",
        requests: {
          active: s.requests.active,
          completed: s.requests.completed,
          failed: s.requests.failed,
          count: s.requests.count,
          avgMs:
            s.requests.count > 0 ? Math.round(s.requests.totalMs / s.requests.count) : 0,
        },
      }));
    return { grants, connections, audit: this.audit.slice(-40) };
  }
}

const g = globalThis as unknown as { __uplinkMcpStore?: McpStore };
export const mcpStore: McpStore = g.__uplinkMcpStore ?? (g.__uplinkMcpStore = new McpStore());

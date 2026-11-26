// OAuth 2.1 helpers for the MCP authorization spec (2025-11-25 revision):
// - Protected Resource Metadata (RFC 9728)
// - Authorization Server Metadata (RFC 8414)
// - PKCE (S256, mandatory - public clients)
// - Bearer access-token resolution
// Uplink acts as its own first-party authorization server. The "account" being
// linked is an existing bridge token namespace - the AI client NEVER receives
// the user's bridge token, only newly-minted scoped MCP tokens.

import { createHash } from "node:crypto";
import { mcpStore, type McpScope } from "./store";
import { MCP_SCOPES } from "./tools";

export function baseOrigin(origin: string): string {
  return origin.replace(/\/+$/, "");
}

/** RFC 9728 document served at /.well-known/oauth-protected-resource */
export function protectedResourceMetadata(origin: string): Record<string, unknown> {
  const o = baseOrigin(origin);
  return {
    resource: `${o}/mcp`,
    authorization_servers: [o],
    scopes_supported: MCP_SCOPES.map((s) => s.id),
    resource_documentation: `${o}/#mcp`,
  };
}

/** RFC 8414 document served at /.well-known/oauth-authorization-server */
export function authorizationServerMetadata(origin: string): Record<string, unknown> {
  const o = baseOrigin(origin);
  return {
    issuer: o,
    authorization_endpoint: `${o}/api/mcp/authorize`,
    token_endpoint: `${o}/api/mcp/token`,
    revocation_endpoint: `${o}/api/mcp/revoke`,
    registration_endpoint: `${o}/api/mcp/register`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_basic"],
    scopes_supported: MCP_SCOPES.map((s) => s.id),
    service_documentation: `${o}/#mcp`,
  };
}

/** PKCE S256 verification (RFC 7636 section 4.6). */
export function verifyPkce(codeChallenge: string, codeVerifier: string): boolean {
  if (typeof codeVerifier !== "string" || codeVerifier.length < 43 || codeVerifier.length > 128)
    return false;
  if (!/^[A-Za-z0-9\-._~]+$/.test(codeVerifier)) return false;
  const digest = createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
  return digest === codeChallenge;
}

export type BearerAuth = {
  grantId: string;
  namespace: string;
  scopes: McpScope[];
  grantClientName: string;
};

/** Resolve "Authorization: Bearer <token>" against issued MCP access tokens. */
export function resolveBearer(headerValue: string | null): BearerAuth | null {
  if (!headerValue) return null;
  const m = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  if (!m) return null;
  const at = mcpStore.resolveAccessToken(m[1].trim());
  if (!at) return null;
  const grant = mcpStore.getGrant(at.grantId);
  if (!grant || grant.revokedAt !== null) return null;
  return {
    grantId: grant.id,
    namespace: grant.namespace,
    scopes: at.scopes,
    grantClientName: grant.clientName,
  };
}

/** Does the scope set permit this tool? Checked on EVERY tool call. */
export function scopePermits(scopes: McpScope[], toolName: string): boolean {
  for (const s of MCP_SCOPES) {
    if (scopes.includes(s.id) && s.tools.includes(toolName)) return true;
  }
  return false;
}

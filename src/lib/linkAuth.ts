// Token auth for the bridge: every request carries a token that IS a namespace.
// The master token sees and reaches everything; any other token is a private
// user namespace (owner scope still means "master token").

import { LINK_TOKEN } from "./linkConfig";

export type AuthScope = "owner" | "user";

export type Auth = {
  token: string;
  scope: AuthScope;
  ok: boolean;
};

export function tokenFromRequest(req: Request): string | null {
  const url = new URL(req.url);
  const t = url.searchParams.get("t");
  if (t && t.trim().length > 0) return t.trim();
  const h = req.headers.get("x-link-token");
  if (h && h.trim().length > 0) return h.trim();
  return null;
}

export function authFromRequest(req: Request): Auth {
  const token = tokenFromRequest(req);
  if (!token) return { token: "", scope: "user", ok: false };
  return { token, scope: token === LINK_TOKEN ? "owner" : "user", ok: true };
}

export function isMaster(token: string | null | undefined): boolean {
  return token === LINK_TOKEN;
}

/** Sessions/cmds visibility: master sees all namespaces, users only their own. */
export function canSee(owner: string, token: string): boolean {
  return token === LINK_TOKEN || owner === token;
}

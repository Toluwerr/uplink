# Handoff

## What the user requested

The user asked to replace every file in `Toluwerr/uplink` with the work produced in this conversation, then continue with another AI. They specifically requested a standard Next.js project because their chat.z.ai environment uses Next.js.

The repository root is the complete working dashboard/backend, ported from the saved and tested Uplink implementation into ordinary Next.js. It is not the paused MCP redesign.

## What was completed

- Full dashboard in the user's preferred blue, borderless, rounded style.
- Luau editor, searchable 28-tool catalog, result view, multiple clients, activity, history, settings, setup dialogs, and log export.
- Backend command queue, atomic delivery, scoped results, timeout, queued cancellation, client unlinking, agent registration, heartbeat, and disconnect.
- Bundled client Lua code with heartbeat/reconnect behavior, remote capture, console buffer, and teleport persistence when executor capabilities allow it.
- Standard Next.js API routes and standalone output.
- Replaced Cloudflare D1 with a portable SQLite adapter. Node 22.13+ is tested. The Bun driver path is implemented but untested.
- Replaced ChatGPT Sites identity with a dashboard password and signed HttpOnly cookie.
- Simplified agent setup to a single private brief URL and one workspace token.

The workspace password and SQLite database must be configured on the target host. They are not checked into GitHub. This is a single-owner dashboard, with scoped workspace tokens for clients and agents.

## Checks that actually passed

After the portability changes:

- `npm run typecheck`
- `npm test`: 11 integration checks against actual API handlers and in-memory SQLite
- `npm run build`: standard Next.js production compilation and standalone output
- A local smoke test of the built standalone server: health check, real HTTP login and cookie authentication, SQLite bootstrap, one-token agent brief, and bundled Lua download

Previous browser checks covered the dashboard, navigation, tool search, result rendering, setup dialog, and dark/light settings. Real Roblox execution remains unverified with a live executor. The new Next.js deployment and login should be tested on the chosen host. Do not describe the draft MCP files as working features.

## Hosting failure that prompted the transfer

The earlier deployment was at `https://uplink.ruralhatch.chatgpt.site` on ChatGPT Sites. Another AI's sandbox reported Cloudflare-branded HTTP 403 responses before it reached the app, including requests to the root with no credentials. Reported egress IP: `47.57.232.232`. Reported Ray IDs:

- `a61ddaed3f9a0454-HKG`
- `a61ddc280e8537d3`

This suggests an edge security block. The exact matched rule/ASN diagnosis was not independently verified. The available Sites controls did not expose WAF configuration or IP allowlisting. No firewall exception was applied and no alternative host was deployed.

This repository removes the Sites-specific runtime/authentication dependency, but it cannot guarantee another hosting network will accept a particular agent's traffic. First deploy, then test `/api/health` from the exact agent that was blocked. Next verify `/api/link/brief?t=...`, register a client, and test one read-only tool before further feature work.

The old live site has not been replaced by this GitHub commit. No production data or credentials have been copied here. Hosting the repository is a separate step.

## Paused MCP work

The user requested a stronger rewrite, then stopped the proposed MCP/plugin approach before it was implemented. The only preserved new design fragments are in `drafts/mcp/`:

- A proposed catalog with 42 tool definitions and JSON Schemas.
- Proposed database schema text.
- Proposed static-validator generator text.

There is no working `/mcp` endpoint, no generated validators, and no MCP plugin in this version. The root application remains the 28-tool bridge. Do not wire the drafts into the build without confirming the user's intended direction and implementing/testing the missing transport, handlers, authentication, persistence, and client changes.

## User preferences

- Commit messages must be exactly `Commit`.
- Keep the blue, rounded, borderless UI and icon controls.
- No decorative presence dots or unnecessary explanatory UI copy.
- Lua source should have no comments.
- The user wants an easy agent connection and is frustrated by wasted tokens. Verify connectivity before starting another large rewrite.

## Deployment on chat.z.ai (2026-11-29)

The site is deployed and verified on the chat.z.ai sandbox at `https://preview-chat-9f15d940-bc6b-4837-856b-a1be32fb29e7.space-z.ai`. The platform proxy (edge WAF to Caddy to the Next.js dev server) rewrites Host to an internal value and only preserves the public subdomain in a custom `abc` header, which broke the strict origin checks and the brief base URL. Three changes fixed this:

- `lib/auth.ts` now exposes `trustedHosts`, `originAllowed`, and `publicBaseUrl`. Login and browser writes accept an Origin whose host matches the request host, `x-forwarded-host`, or the `abc`-derived `*.space-z.ai` host; cross-site origins are still rejected.
- `lib/bridge.ts` uses `originAllowed` for browser writes and `publicBaseUrl` for the brief, so agents receive the public URL.
- `next.config.ts` adds `allowedDevOrigins` for the preview domain.

Verified through the public URL: `/api/health`, password login with browser Origin (200) and foreign Origin (403), bootstrap, agent brief with correct base URL, client registration, queued `execute-lua` delivery through `link/cmd`, result posting through `link/result`, command read-back, SSE stream, `/client.lua` download, and both pages in a real browser with no console errors. All 11 integration checks still pass. The admin password and session secret live only in the sandbox `.env`; the SQLite database was reset before handover.

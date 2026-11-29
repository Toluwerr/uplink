# Current handoff

The latest implementation is Uplink 3, a standard Next.js app with a new black/charcoal interface and a new JSON agent protocol.

The old UI, in-page branding, command editor, history page, 28-tool catalog, named tool handlers, and paused MCP drafts are removed. The tab favicon remains unchanged. This is not an MCP implementation and does not create a ChatGPT plugin.

The agent starts from one private `/api/bridge?t=...` link. The bridge exposes session discovery, structured context, general Luau evaluations, independent batches, idempotent retries, bounded waits, result handles, cancellation, stable instance references, instance watches, and explicit recovery instructions. Read `lib/protocol.ts` or the live `/.well-known/agent-bridge` for the wire reference.

The client runtime was rewritten for this protocol. Deploying the web code requires running a fresh client snippet; old `/api/link/*` clients will not connect. `public/client.lua` and `Toluwerr/Scripts-/GameLink.lua` contain the same runtime. Legacy `GameLinkBase` and `GameLinkToken` globals are accepted only as configuration aliases; the old transport is not retained.

Use Node 22.13+, a strong `UPLINK_ADMIN_PASSWORD`, and persistent `UPLINK_DB_PATH` storage. No live keys, database, or password are committed. Existing workspace tokens persist when the same SQLite database is retained; previous request tables remain unused rather than being destructively removed.

The user wants concise UI copy, no decorative presence dots, no tool browser, no workspace/editor, no history page, and no in-page Uplink logo or wordmark. Follow the black/charcoal palette and system typography in `app/globals.css`.

Commit messages must be exactly `Commit`. Do not claim live Roblox validation or external agent reachability from local protocol tests. The earlier `chatgpt.site` endpoint reportedly blocked another agent's network at Cloudflare's edge; no firewall rule was changed by this work.

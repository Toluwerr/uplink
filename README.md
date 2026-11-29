# Uplink

A standard Next.js application for connecting a Roblox client to a web dashboard and AI agents.

This repository contains the dashboard built in this conversation, its 28-tool backend, the Lua client, and a portable Node/Bun SQLite adapter. It does not require ChatGPT Sites, Vinext, Cloudflare Workers, D1, a second service-access header, or a ChatGPT login.

## Start

Use Node.js **22.13 or later**. The database adapter also includes a Bun SQLite path; Node is the runtime verified here.

```sh
npm ci
cp .env.example .env.local
```

Set `UPLINK_ADMIN_PASSWORD` to a strong password of at least 16 characters. Optionally set a separate `UPLINK_SESSION_SECRET`. Never commit these values.

```sh
npm run dev
```

Open `http://localhost:3000`. Sign in with the dashboard password, then choose **Link client**. The generated snippet loads this repository's `/client.lua`; it does not load an old GitHub client or the old bridge.

Bun-based development environments can use `bun install` and `bun run dev`; the package scripts invoke the standard Next.js CLI. There is no custom frontend framework.

## Production

```sh
npm ci
npm run build
npm start
```

`next.config.ts` enables `output: "standalone"`. The build script copies `public/` and `.next/static/` into that output. `npm start` launches `.next/standalone/server.js`. The host supplies its `PORT` and the environment variables shown in `.env.example`.

Set `UPLINK_DB_PATH` to a file on persistent storage. The default is `./data/uplink.sqlite`. The database initializes its schema automatically; `npm run db:push` can also initialize it explicitly. No production database or live credentials are included in this repository.

The backend needs a long-running Node/Bun process and a writable SQLite database. Static hosting alone is insufficient. Multiple independently scaled instances need a shared database and coordinated queue; that adaptation has not been made.

## Agent connection

Choose **Connect agent** and copy the handoff. It contains one private connection link:

```text
https://YOUR_HOST/api/link/brief?t=YOUR_WORKSPACE_TOKEN
```

The brief returns the tool definitions, token, and workflow. Subsequent API requests accept either `x-link-token: YOUR_WORKSPACE_TOKEN` or `?t=YOUR_WORKSPACE_TOKEN`. No `OAI-Sites-Authorization` header is needed.

Keep the connection link private. It grants access to the linked clients. Avoid placing it in public logs or public issues.

Before running a tool, the agent should list sessions, select the intended client explicitly, and obtain the user's task. The copied handoff includes this guidance.

## Included functionality

- Dark/blue and light themes, rounded controls, reduced motion, and compact spacing.
- Overview, Luau workspace, searchable tools, activity, history, settings, and password login.
- 28 working tool definitions and a bundled Lua implementation.
- Multiple clients, scoped command delivery and results, cancellation before delivery, timeout handling, and client unlinking.
- Persistent sessions, command history, agent presence, and event records.
- Browser event stream with automatic reconnection; server snapshots refresh every 2.5 seconds.
- Client heartbeat, remote capture where supported, result retries, and teleport queuing where supported.
- Named agent connection/heartbeat/disconnection endpoints and JSON log export.

## Source map

| Path | Purpose |
| --- | --- |
| `app/page.tsx` | Dashboard and interactions |
| `app/globals.css` | Responsive UI theme |
| `app/login/page.tsx` | Dashboard login |
| `app/api/[...path]/route.ts` | Next.js API entry point |
| `lib/bridge.ts` | API, client lifecycle, queue, results, and event stream |
| `lib/tools.ts` | 28-tool catalog and argument validation |
| `lib/auth.ts` | Password login and signed HttpOnly session cookie |
| `lib/db.ts` | SQLite adapter for Node and Bun |
| `lib/db-schema.ts` | Idempotent database schema |
| `public/client.lua` | Roblox client daemon and tool handlers |
| `scripts/test-bridge.mjs` | Isolated integration checks |
| `HANDOFF.md` | Current status and known hosting issue for the next AI |
| `drafts/mcp/` | Paused, incomplete MCP design fragments |

## Verification

```sh
npm run typecheck
npm test
npm run build
```

The standard Next.js production build, TypeScript check, and **11 integration checks** passed after the Node/SQLite port. The tests exercise the actual API handlers and SQLite database in memory, including login, forged-header rejection, workspace isolation, session selection, command delivery, scoped results, cancellation, blocking agent requests, remote-event filtering, agent presence, streaming, and unlinking.

The built standalone Node server also passed a local HTTP smoke test covering health, login, session cookie, SQLite initialization, agent brief, and Lua download.

The original dashboard received browser checks before this port. The new login, hosting environment, Bun runtime path, and real Roblox executor behavior have not received an end-to-end deployment test on chat.z.ai. Run that check there before calling the deployment ready.

A public reachability probe is available at `GET /api/health`. It returns no private workspace data.

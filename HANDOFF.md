# Uplink 3.1 handoff

This change updates code in `Toluwerr/uplink` only. The other agent owns compilation, hosting and deployment. Do not deploy a Site or change its audience as part of this handoff. Commit messages remain exactly `Commit`.

The existing JSON HTTP bridge now invokes 289 real executor-tool implementations across 22 categories. It remains a bridge; no MCP server, SDK transport, ChatGPT plugin, new dashboard or tool browser was added. Existing raw `run`, `batch`, `observe`, `result` and cancellation flows remain supported.

Start with `docs/EXECUTOR_RESEARCH.md`, `docs/EXECUTOR_TOOLS.md`, `lib/protocol.ts`, and `lib/executor/engine.ts`. Tool implementation source and attribution are pinned and recorded there. `POST /api/bridge` accepts `tools` for discovery/schema lookup and `tool` for execution. Tool calls return `tool_` handles recovered through the existing `result` and `cancel` actions. Named calls require an `agentId` from `hello` and a fresh runtime advertising `toolRuntime`.

Deploying agent steps:

1. Use Node 22.13+, run `npm ci`, `npm run typecheck`, `npm test`, then the production build. This change did not run the site build or deploy.
2. Keep the existing SQLite file and credentials. New tables are additive; do not drop or replace existing tables. Tool roots, playbooks, selections and traces are workspace-scoped.
3. Run a fresh `public/client.lua` snippet on every Roblox target after deployment. No copy in another repository was updated. The old runtime can still accept raw evaluations but named tools require the upgrade.
4. Live-test the target executor: capabilities, inspection, a small reversible write, nested `script`, VM reset, cancellation, restart epochs, and any spy/actor APIs actually available. Local tests are not live Roblox validation.
5. For Windows window listing/screenshots, run the optional Node relay on the Roblox computer, with `UPLINK_URL`, `UPLINK_TOKEN`, and `UPLINK_CLIENT_ID` in its environment. See README. Otherwise those two tools return `NATIVE_HOST_REQUIRED` explicitly.

Tool work has deadlines, separate normal/nested/host execution lanes, input-aware retry keys and result leases. A stopped worker is detected by its expired heartbeat within about 30 seconds; interrupted tool work is never automatically replayed. Already applied effects remain possible. Multiple HTTP worker processes may share the same SQLite storage; each active worker maintains its own heartbeat. Do not move this background orchestration onto a request-frozen serverless runtime without a durable worker.

Persistent VMs are scoped by agentId plus optional `arguments.agent`. A VM allows one evaluation at a time and returns VM_BUSY on contention. Up to 32 scopes are retained per client runtime. A VM reset clears that scope's globals, not game state. Client `autoReconnect` defaults false, so teleport autoexecution requires explicit runtime configuration.

The user wants concise UI copy, no decorative presence dots, no tool browser/editor/history page, and no in-page Uplink logo/wordmark. The dashboard and CSS were left unchanged.

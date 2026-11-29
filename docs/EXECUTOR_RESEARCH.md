# Executor bridge research and adaptation

The researched reference is [okenjioxx/executor-mcp-roblox](https://github.com/okenjioxx/executor-mcp-roblox), pinned to commit `367e5e15a0661b2309088cc77377bff47254c939`. Its runtime tool registry contains **289 implementations across 22 categories**. The repository About text says 288; the actual `allTools()` registration, individual `defineTool()` files, and schemas were inspected and counted. [The generated inventory](EXECUTOR_TOOLS.md) reflects code, not marketing counts.

A smaller comparison, [Just3itx/roblox-executor-mcp](https://github.com/Just3itx/roblox-executor-mcp), documents the same basic execution, inspection, remote-spy, client selection, and Windows screenshot distinction. MCP itself has no universal executor tool list: [the protocol defines discovery and invocation](https://modelcontextprotocol.io/specification/2025-11-25/server/tools); each implementation defines its own tools and schemas.

## What was reused

The reference's transport-independent `src/tools` modules, their dependency graph in `src/application` and `src/domain`, and the embedded Cobalt bundle are vendored under `lib/executor/vendor`. Uplink invokes those real implementations with an adapter for `ToolContext`. The MCP SDK, MCP transport, upstream HTTP server, dashboard, and WebSocket connector were not imported. `zod` validates the actual schemas and produces JSON Schema for discovery.

Upstream MIT and Cobalt Apache notices/provenance are retained in `licenses/executor-mcp`. The embedded bundle retains its source notices. Local modifications include extensionless TypeScript imports, an executable body for `vm-reset`, and parentheses around a string literal before `:gsub` in `send-packet` (caught by actual Luau compilation). `execute-file` reads the selected executor's workspace rather than the HTTP server's filesystem. Uplink overrides transport-specific descriptions and agent labels in `catalog.ts`.

## Integration boundaries

| Concern | Uplink implementation |
| --- | --- |
| Transport | Existing authenticated JSON HTTP bridge; `tools` and `tool` actions added alongside raw `run` |
| Discovery | 289 names, 22 categories, keyword/category filters, numeric pagination, exact schemas, state-write flags, and capability requirements |
| Routing | Per-agent sticky account selection; per-call target overrides; snapshots of target epochs prevent a multi-stage call continuing in a restarted client |
| Results | Durable `tool_` handles; `result`/`cancel` actions; input-aware idempotency; heartbeat expiry marks interrupted work failed without replay |
| Script orchestration | Persistent VMs per agentId/label; `mcp.call`, camelCase methods, `all`, `parallel`, `defer`, and `help` over HTTP |
| Nested work | Separate execution lane; tokens pinned to parent request, client, epoch and lease; budgets and recursion limits |
| Persistence | Workspace-scoped SQLite playbooks, agent selections, tool results and bounded session traces |
| Executor APIs | Actual capability registration plus implementation-level guards; unsupported APIs produce errors |
| Semantic search | Labeled `local-token-hash` similarity by default; optional OpenAI-compatible embeddings endpoint; endpoint errors are propagated |
| Windows tools | Optional `scripts/native-host-relay.mjs` on the Roblox computer; typed allowlist of two operations; separate host lane; PNG data and path returned |

Native tools never execute a generic shell command on the HTTP server. The relay accepts only window enumeration and screenshots of `RobloxPlayerBeta`; screenshot destinations remain inside its capture directory. Capture uses desktop pixels, so the Roblox window must be visible and unobscured. A relay cannot keep an offline executor falsely online.

Uplink's `mcp` scripting table is an API name retained for compatibility with reference examples. It does not implement MCP JSON-RPC. Parallel scripting uses four HTTP workers and at most 16 entries; it does not claim one WebSocket batch frame. Per-client queues have separate normal, nested and host lanes; capacity is shared by agents targeting a client.

## Verification and remaining live checks

`npm run typecheck` and `npm test` cover protocol regressions, all 289 schemas, authenticated routing/isolation, retry keys, leases, cancellation, interrupted-call detection, playbooks, nested RPC, native-host queue isolation, actual Luau compilation, serializer budgets, and persistent VM behavior. Generated-source fixtures compile 234 tool snippets; this is syntax coverage of representative branches, not execution of all tools against Roblox.

The Luau test VM has a protected-call limitation for thrown assertions, so the RPC failure fixture checks propagation at its JavaScript boundary. Roblox-specific APIs and real Cobalt/Ketamine behavior still need live validation on the target executor. Windows capture needs a Windows computer; it was protocol-tested with a simulated native relay, not photographed on this Linux host.

No production build or deployment is performed as part of this code change. The deploying agent must run its build, keep SQLite on persistent storage, and load the updated `public/client.lua` on every Roblox target. Other repositories' runtime copies were not changed.

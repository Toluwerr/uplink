# Uplink 3.1

A Next.js dashboard and a general-purpose Roblox agent bridge.

## Start

Node.js 22.13+ is required for the verified SQLite runtime.

```sh
npm ci
cp .env.example .env.local
```

Set `UPLINK_ADMIN_PASSWORD` to a strong password of at least 16 characters. Then:

```sh
npm run dev
```

Open `http://localhost:3000`, sign in, and choose **Link client**. Run the copied snippet in Roblox. **Connect agent** provides one private connection link.

```sh
npm run build
npm start
```

The production build uses standard Next.js standalone output. Configure `UPLINK_DB_PATH` on persistent storage. The default is `./data/uplink.sqlite`. The adapter supports a Bun SQLite path, but Node is the verified runtime. No database or live credentials are included.

## Interface

The site has Sessions, Agents, and Settings. Session context and live events are read-only views. Only pending requests appear, with cancellation controls. There is no command editor, command-history page, fixed tool catalog, in-page wordmark, or in-page product logo. The existing favicon is retained.

## Agent protocol

This is a JSON HTTP protocol, not an MCP server.

- `GET /.well-known/agent-bridge`: public protocol reference; no private context.
- `GET /api/bridge?t=TOKEN`: authenticated reference and current session context.
- `POST /api/bridge`: one of `hello`, `observe`, `tools`, `tool`, `run`, `batch`, `result`, `cancel`, or `goodbye`.
- `POST /api/client`: runtime registration, polling, results, and disconnect.
- `GET /api/health`: public reachability check.

Authentication accepts `Authorization: Bearer TOKEN`, `x-link-token`, or `?t=TOKEN`. There is no second service-access header. Connection links are credentials; keep them private.

Start an agent:

```json
{"action":"hello","name":"My agent","version":"optional"}
```

Select a returned client id when more than one is online. Submit Luau:

```json
{
  "action":"run",
  "agentId":"ID_FROM_HELLO",
  "clientId":"CLIENT_ID",
  "code":"return ctx.snapshot()",
  "label":"Read session",
  "idempotencyKey":"one-unique-key-for-this-evaluation",
  "waitMs":20000
}
```

Results contain `state`, `id`, `pending`, and, when complete, structured `result.values`, captured `result.output`, and duration. A pending result includes the next request to make. Reuse the same idempotency key only to retry the exact same code and client; the server returns the original request instead of executing it again. Keep correlation in `requestId` when needed.

`batch` accepts up to eight independent request objects. Each gets its own identifier or error. Two evaluations may run on a client at once; up to sixteen requests may be outstanding. Observe accepts a numeric event cursor and a bounded wait. The protocol reference includes complete examples, limits, error recovery, and runtime primitives.

Evaluations receive `ctx`:

- `snapshot()` reads current game, character, camera, and performance context.
- `resolve(pathOrRef)` accepts dot paths, arrays of exact names, or returned `@` references.
- `describe(instance)` reads identity, common properties, attributes, and children.
- `watch(instance, options)` and `unwatch(id)` manage live property/child subscriptions.
- `emit(value)` publishes bounded context events.
- `checkpoint()` and `sleep(seconds)` support cooperative cancellation.

Roblox APIs remain available inside evaluations. Instances and common Roblox value types receive explicit serialization tags. Circular and oversized data is marked as truncated. Named executor tools use the same runtime and transport; see the next section.

## Named executor tools

The bridge registers **289 real tool implementations across 22 categories** from a pinned executor-MCP reference, adapted to Uplink's existing HTTP protocol. It does not run an MCP server. See [research and provenance](docs/EXECUTOR_RESEARCH.md) and the [complete inventory](docs/EXECUTOR_TOOLS.md).

Discover names and exact schemas instead of guessing parameters:

```json
{"action":"tools","query":"script","limit":50}
```

```json
{"action":"tools","name":"get-players"}
```

Invoke with the agentId from `hello`:

```json
{
  "action":"tool",
  "agentId":"ID_FROM_HELLO",
  "clientId":"CLIENT_ID",
  "name":"get-players",
  "arguments":{},
  "idempotencyKey":"players-001",
  "waitMs":20000
}
```

Tool handles begin with `tool_`. Use the same `result`/`cancel` actions; a completed `result` contains `{data, summary?, isError}`. Arguments are schema-validated. `select-client` stores an account-sticky selection per agent. Per-call `clientId` and supported `arguments.client` overrides must agree. Client epochs, deadlines, leases and scoped retry keys prevent silent replay into a restarted game. Interrupted server work fails after heartbeat expiry; applied effects may remain.

For orchestration, call `script` with `{source, persistent?}`. Its Luau receives `mcp.getPlayers()`, `mcp.call('tool-name', args)`, `mcp.help('tool-name')`, `mcp.all`, `mcp.parallel`, and `mcp.defer`. Parallel work has four HTTP workers and a maximum of 16 entries; nested evaluations use their own lane so parent scripts do not occupy every execution slot. Tokens are pinned to the parent evaluation and client, budgeted, and revoked on completion. Nested scripts/replay/VM resets are rejected.

VM globals persist per agentId and optional `arguments.agent` label. A scope permits one evaluation at a time (`VM_BUSY` on contention), and `vm-reset` clears only that scope. Playbooks, selections, traces and tool results use workspace-scoped SQLite records. Semantic search reports `local-token-hash` similarity unless an OpenAI-compatible embeddings endpoint is configured with `UPLINK_EMBEDDINGS_URL`, `UPLINK_EMBEDDINGS_MODEL`, and optional `UPLINK_EMBEDDINGS_KEY`.

Executor-specific APIs are probed on registration and checked by their implementations. A registered tool is not a promise that a particular executor supports it. Named execution requires the updated 3.1 runtime; raw evaluations remain compatible with 3.0.

### Optional Windows host relay

The two OS window tools need a process on the Windows computer running Roblox. From a terminal on that computer, set `UPLINK_URL` to the bridge origin, `UPLINK_TOKEN` to the private connection token, and `UPLINK_CLIENT_ID` to its connected Roblox client id. Run:

```sh
node scripts/native-host-relay.mjs
```

`list-roblox-windows` returns actual Roblox window PIDs/titles. `screenshot-window` returns PNG base64, dimensions, and its saved local path. Specify `processId` or `windowTitle` when more than one window is open. Captures are desktop pixels; keep the window visible and unobscured. `savePath` must be a PNG inside `UPLINK_CAPTURE_DIRECTORY` (defaults to `UplinkCaptures` under the relay computer's temp directory).

The relay accepts only those two typed operations; it does not provide a generic host shell. Native work has a separate queue and leases, and never reaches the Luau evaluator or the HTTP server's OS. Without a live relay, calls return `NATIVE_HOST_REQUIRED`. `nativeHost` in observed client capabilities reports relay presence.

## Lifecycle and limits

Every client launch has an epoch. Restarting a client cancels old requests instead of replaying them in a new game state. Each delivered request has a lease; stale or mismatched results are rejected and duplicate result delivery is safe. Idempotency keys prevent duplicate submission after transport failures.

Queued cancellation is immediate. Running cancellation is delivered to the runtime, which stops yielding evaluation tasks when supported. Cancellation cannot undo applied effects, and non-yielding code or blocked executor primitives may not be interruptible.

Context is sent by the client approximately once per second. The dashboard uses an event stream with a 1.5-second snapshot interval and pauses its stream in hidden tabs. Only active requests are shown. Terminal results are retained for 24 hours for explicit result recovery; event retention is capped at 2,000 records per workspace. Old database tables are left untouched and are no longer used by this version.

The runtime is self-contained and does not fetch a UI library. This change updates `public/client.lua` in this repository only. Other repositories may contain older runtime copies. Existing deployments need a fresh client snippet after deploying this code. Teleport reconnection is opt-in through `getgenv().Uplink.autoReconnect = true`; the default does not queue autoexecution.

## Verification

```sh
npm run typecheck
npm test
npm run build
```

The integration tests run real handlers and SQLite in memory. They also cover all 289 schemas, named-tool routing, nested RPC, token lifetime/budgets, native-host queue isolation, and actual Luau compilation of the client plus representative generated tool snippets. Serializer and VM behavior run in a Luau test VM. They cover authentication, discovery, removal of the old endpoints, correlation, retry keys, client selection, leases, result isolation, cancellation, partial batches, restart epochs, context/watch events, pending-result recovery, presence, and dashboard streaming.

Desktop/mobile browser checks use an isolated visual fixture with representative session data. Real Roblox executor execution, executor-specific APIs, and reachability from an external agent network still require testing on the deployed host. A code update cannot change a hosting provider's edge firewall.


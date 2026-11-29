# Uplink 3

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
- `POST /api/bridge`: one of `hello`, `observe`, `run`, `batch`, `result`, `cancel`, or `goodbye`.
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

Roblox APIs remain available inside evaluations. Instances and common Roblox value types receive explicit serialization tags. Circular and oversized data is marked as truncated. No old named tool handlers remain.

## Lifecycle and limits

Every client launch has an epoch. Restarting a client cancels old requests instead of replaying them in a new game state. Each delivered request has a lease; stale or mismatched results are rejected and duplicate result delivery is safe. Idempotency keys prevent duplicate submission after transport failures.

Queued cancellation is immediate. Running cancellation is delivered to the runtime, which stops yielding evaluation tasks when supported. Cancellation cannot undo applied effects, and non-yielding code or blocked executor primitives may not be interruptible.

Context is sent by the client approximately once per second. The dashboard uses an event stream with a 1.5-second snapshot interval and pauses its stream in hidden tabs. Only active requests are shown. Terminal results are retained for 24 hours for explicit result recovery; event retention is capped at 2,000 records per workspace. Old database tables are left untouched and are no longer used by this version.

The runtime is self-contained and does not fetch a UI library. The matching runtime is also committed to `Toluwerr/Scripts-/GameLink.lua`. Existing deployments need the new client snippet after deploying this code.

## Verification

```sh
npm run typecheck
npm test
npm run build
```

The integration tests run real handlers and SQLite in memory. They cover authentication, discovery, removal of the old endpoints, correlation, retry keys, client selection, leases, result isolation, cancellation, partial batches, restart epochs, context/watch events, pending-result recovery, presence, and dashboard streaming.

Desktop/mobile browser checks use an isolated visual fixture with representative session data. Real Roblox executor execution, executor-specific APIs, and reachability from an external agent network still require testing on the deployed host. A code update cannot change a hosting provider's edge firewall.

export const PROTOCOL = "uplink/3";
export const discovery = {
  protocol: PROTOCOL,
  endpoint: "/api/bridge",
  authentication: {
    header: "Authorization: Bearer <connection token>",
    alternative: "?t=<connection token>",
    dashboard: "Signed dashboard cookie",
  },
  request: {
    action:
      "hello | observe | tools | tool | run | batch | result | cancel | goodbye",
    requestId: "Optional correlation identifier. Echoed in every response.",
  },
  actions: {
    tools: {
      body: {
        action: "tools",
        query: "Optional keyword",
        category: "Optional exact category",
        cursor: 0,
        limit: 50,
        schemas: false,
      },
      returns:
        "Paginated implemented executor tools, categories, capability requirements, availability, and nextCursor. Pass name instead to retrieve one complete JSON input schema. Two native Windows desktop tools require a separate host relay and are explicitly unavailable.",
    },
    tool: {
      body: {
        action: "tool",
        agentId: "From hello",
        clientId: "Optional target override",
        name: "get-players",
        arguments: {},
        idempotencyKey: "unique-key-for-this-tool-call",
        waitMs: 20000,
        timeoutMs: 180000,
      },
      returns:
        "A tool_ result handle. Use result or cancel with that id. Completed result is {data, summary?, isError}; runtime errors and unsupported APIs produce failed results. Selecting a client is per-agent and account-sticky. Calls to script provide the mcp scripting table through the HTTP bridge; Uplink is not an MCP server.",
    },
    hello: {
      body: {
        action: "hello",
        name: "Agent name",
        version: "Optional model or client version",
      },
      returns: "An agentId, connected clients, and protocol reference.",
    },
    observe: {
      body: {
        action: "observe",
        clientId: "Optional when exactly one client is online",
        after: 0,
        waitMs: 0,
      },
      returns:
        "Live client context, active requests, and events after the numeric event cursor. waitMs is bounded to 20 seconds.",
    },
    run: {
      body: {
        action: "run",
        agentId: "From hello",
        clientId: "Selected client",
        code: "return ctx.snapshot()",
        label: "Read session",
        idempotencyKey:
          "Unique key reused only when retrying this exact request",
        waitMs: 20000,
        timeoutMs: 60000,
      },
      returns:
        "A completed result or an explicit pending requestId. Use result to continue waiting. A retry with the same key never creates a second request.",
    },
    batch: {
      body: {
        action: "batch",
        agentId: "From hello",
        clientId: "Selected client",
        requests: [
          {
            code: "return game.PlaceId",
            label: "Place",
            idempotencyKey: "unique-item-key",
          },
        ],
      },
      returns:
        "One independently tracked request per item, with per-item errors. Up to 8 items.",
    },
    result: {
      body: {
        action: "result",
        id: "Request identifier returned by run",
        waitMs: 20000,
      },
      returns:
        "Request state and structured output. Repeating this read is safe.",
    },
    cancel: {
      body: { action: "cancel", id: "Request identifier" },
      returns:
        "Queued work is cancelled immediately; running work receives a cancellation request. Effects already applied are not reversed.",
    },
    goodbye: {
      body: { action: "goodbye", agentId: "From hello" },
      returns: "Closes this agent presence record.",
    },
  },
  runtime: {
    language: "Luau",
    tools:
      "Named tools require a fresh 3.1 runtime. script provides mcp.call(name,args), camelCase methods, mcp.all/parallel, mcp.defer, and mcp.help. Persistent VMs are scoped by agentId and optional agent label. Nested RPCs have a separate execution lane, a pinned client, and a per-script call budget.",
    context:
      "Each evaluation receives ctx. Use return for results. Console output and return values are captured separately.",
    primitives: {
      "ctx.snapshot()":
        "Current game, local character, camera, players, and performance context.",
      "ctx.resolve(pathOrRef)":
        "Resolve a dot path, an array of exact instance names, or an @reference from a previous result.",
      "ctx.describe(instance)":
        "Identity, stable reference, class, common properties, attributes, and direct children.",
      "ctx.watch(instance, options)":
        'Subscribe to property or child changes. options = {properties={"Name"},children=true}. Returns a watch id.',
      "ctx.unwatch(id)": "Release an instance watch and its connections.",
      "ctx.emit(value)":
        "Publish bounded context data to the live event stream.",
      "ctx.checkpoint()": "Check whether the request has been cancelled.",
      "ctx.sleep(seconds)": "Yield while checking cancellation.",
    },
    serialization:
      'Instances return {$type:"Instance",ref:"@...",path:[...],class:"..."}. Vector3, Color3, and CFrame carry explicit $type tags. Large or circular data is marked as truncated.',
    cancellation:
      "Yielding evaluations can be stopped. Non-yielding code or blocking executor primitives may not be interruptible.",
  },
  recovery: {
    NO_CLIENT:
      "The response is waiting. Link a Roblox client and observe again.",
    SELECT_CLIENT: "Use one of the returned client ids explicitly.",
    CLIENT_OFFLINE:
      "Wait for the client to reconnect; do not replay a write automatically.",
    IDEMPOTENCY_CONFLICT:
      "The key was reused for different code or a different client. Correct the request or choose a new key.",
    PENDING: "Read result with the same id; do not submit the code again.",
    RUNTIME_UPGRADE_REQUIRED:
      "Run the updated public/client.lua snippet. Existing raw run calls remain compatible.",
    NATIVE_HOST_REQUIRED:
      "This operation needs a native Windows relay on the Roblox computer; the HTTP host cannot access that desktop.",
    SERVER_RESTARTED:
      "The interrupted tool was not replayed. Inspect applied effects before issuing a new key.",
    AUTH_REQUIRED:
      "Use the private connection token. A 403 HTML firewall page is a hosting/network failure, not a JSON protocol response.",
  },
  limits: {
    batch: 8,
    codeBytes: 100000,
    waitMs: 20000,
    timeoutMs: 300000,
    activePerClient: 2,
    queuedPerClient: 16,
  },
  examples: [
    {
      action: "run",
      code: "return ctx.snapshot()",
      idempotencyKey: "read-session-001",
    },
    {
      action: "run",
      code: 'local folder = ctx.resolve("Workspace")\nreturn ctx.describe(folder)',
      idempotencyKey: "inspect-workspace-001",
    },
  ],
};

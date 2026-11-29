export type Param = {
  name: string;
  type: "string" | "number" | "boolean" | "array" | "object";
  required?: boolean;
  default?: unknown;
};
export type BridgeTool = {
  name: string;
  group: string;
  desc: string;
  params: Param[];
};
const p = (
  name: string,
  type: Param["type"] = "string",
  required = false,
  value?: unknown,
): Param => ({
  name,
  type,
  required,
  ...(value !== undefined ? { default: value } : {}),
});
export const groups = [
  "Session",
  "Execute",
  "World",
  "Data model",
  "Remotes",
  "Scripts",
  "Character",
  "Lifecycle",
];
export const tools: BridgeTool[] = [
  {
    name: "list-sessions",
    group: "Session",
    desc: "List your linked clients and their current connection state.",
    params: [],
  },
  {
    name: "get-client",
    group: "Session",
    desc: "Inspect the executor, player, performance, and client capabilities.",
    params: [],
  },
  {
    name: "console-logs",
    group: "Session",
    desc: "Read buffered game console output.",
    params: [
      p("limit", "number", false, 40),
      p("install", "boolean", false, true),
    ],
  },
  {
    name: "execute-lua",
    group: "Execute",
    desc: "Run Luau on the selected client and return its result.",
    params: [p("code", "string", true)],
  },
  {
    name: "get-game",
    group: "World",
    desc: "Read the current experience and server details.",
    params: [],
  },
  {
    name: "get-players",
    group: "World",
    desc: "Inspect players, health, teams, and positions.",
    params: [],
  },
  {
    name: "get-player",
    group: "World",
    desc: "Inspect a player by username or display name.",
    params: [p("user", "string", true)],
  },
  {
    name: "list-nearby-players",
    group: "World",
    desc: "Find players near your character.",
    params: [p("radius", "number", false, 100)],
  },
  {
    name: "raycast-camera",
    group: "World",
    desc: "Inspect the instance under your crosshair.",
    params: [p("distance", "number", false, 1000)],
  },
  {
    name: "list-sounds",
    group: "World",
    desc: "List playing sounds and their properties.",
    params: [p("limit", "number", false, 20)],
  },
  {
    name: "list-animations",
    group: "World",
    desc: "Read your currently playing animation tracks.",
    params: [],
  },
  {
    name: "find-instances",
    group: "Data model",
    desc: "Find instances by name, class, and scope.",
    params: [
      p("query", "string", false, ""),
      p("class", "string", false, ""),
      p("scope", "string", false, "ReplicatedStorage"),
      p("limit", "number", false, 25),
    ],
  },
  {
    name: "get-instance",
    group: "Data model",
    desc: "Inspect an instance and its readable properties.",
    params: [p("path", "string", true), p("props", "array", false, [])],
  },
  {
    name: "get-children",
    group: "Data model",
    desc: "Explore children of an instance as a nested tree.",
    params: [
      p("path", "string", true),
      p("depth", "number", false, 1),
      p("limit", "number", false, 40),
    ],
  },
  {
    name: "set-properties",
    group: "Data model",
    desc: "Update properties on a selected instance.",
    params: [p("path", "string", true), p("props", "object", true)],
  },
  {
    name: "list-remotes",
    group: "Remotes",
    desc: "List RemoteEvents and RemoteFunctions in a scope.",
    params: [
      p("scope", "string", false, "ReplicatedStorage"),
      p("limit", "number", false, 40),
    ],
  },
  {
    name: "fire-remote",
    group: "Remotes",
    desc: "Call a RemoteEvent on the selected client.",
    params: [p("remote", "string", true), p("args", "array", false, [])],
  },
  {
    name: "invoke-remote",
    group: "Remotes",
    desc: "Call a RemoteFunction and read its result.",
    params: [p("remote", "string", true), p("args", "array", false, [])],
  },
  {
    name: "remote-traffic",
    group: "Remotes",
    desc: "Read captured remote calls with filters.",
    params: [
      p("remote", "string", false, ""),
      p("method", "string", false, ""),
      p("limit", "number", false, 40),
    ],
  },
  {
    name: "decompile-script",
    group: "Scripts",
    desc: "Read a script source when the executor supports decompiling.",
    params: [
      p("path", "string", true),
      p("offset", "number", false, 0),
      p("length", "number", false, 1600),
    ],
  },
  {
    name: "script-grep",
    group: "Scripts",
    desc: "Search a text pattern across available script sources.",
    params: [
      p("pattern", "string", true),
      p("scope", "string", false, "ReplicatedStorage"),
      p("limit", "number", false, 10),
      p("maxScripts", "number", false, 60),
    ],
  },
  {
    name: "teleport",
    group: "Character",
    desc: "Move your character to a player or coordinates.",
    params: [
      p("player", "string", false, ""),
      p("position", "array", false, []),
    ],
  },
  {
    name: "send-chat",
    group: "Character",
    desc: "Send a message from the selected game client.",
    params: [p("message", "string", true)],
  },
  {
    name: "set-character",
    group: "Character",
    desc: "Adjust local character properties.",
    params: [
      p("walkSpeed", "number"),
      p("jumpPower", "number"),
      p("health", "number"),
      p("god", "boolean"),
    ],
  },
  {
    name: "anti-afk",
    group: "Character",
    desc: "Enable or disable the client idle handler.",
    params: [p("enabled", "boolean", true)],
  },
  {
    name: "interact",
    group: "Character",
    desc: "Trigger a prompt or click detector by path or proximity.",
    params: [
      p("path", "string", false, ""),
      p("nearest", "string", false, "prompt"),
      p("radius", "number", false, 20),
    ],
  },
  {
    name: "rejoin",
    group: "Lifecycle",
    desc: "Reconnect to the current server or experience.",
    params: [],
  },
  {
    name: "leave",
    group: "Lifecycle",
    desc: "Disconnect the selected client from Roblox.",
    params: [],
  },
];
export function validateArgs(tool: BridgeTool, input: Record<string, unknown>) {
  const args: Record<string, unknown> = {};
  for (const p of tool.params) {
    const v = input[p.name] ?? p.default;
    if (v === undefined || v === null || (p.required && v === "")) {
      if (p.required) throw new Error(p.name + " is required.");
      continue;
    }
    if (
      p.type === "array"
        ? !Array.isArray(v)
        : p.type === "object"
          ? typeof v !== "object" || Array.isArray(v)
          : typeof v !== p.type
    )
      throw new Error(p.name + " must be " + p.type + ".");
    if (typeof v === "number" && !Number.isFinite(v))
      throw new Error(p.name + " must be finite.");
    args[p.name] = v;
  }
  return args;
}
function lua(v: unknown): string {
  if (v === null || v === undefined) return "nil";
  if (typeof v === "string")
    return JSON.stringify(v).replace(
      /\\u([0-9a-fA-F]{4})/g,
      (_, h) => "\\u{" + h + "}",
    );
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return "{" + v.map(lua).join(",") + "}";
  return (
    "{" +
    Object.entries(v as Record<string, unknown>)
      .map(([k, v]) => "[" + lua(k) + "]=" + lua(v))
      .join(",") +
    "}"
  );
}
export function toolCode(name: string, args: Record<string, unknown>) {
  return `local fn = getgenv().__UplinkTools and getgenv().__UplinkTools[${lua(name)}]\nif not fn then error("Reload the latest Uplink client to use this tool") end\nreturn fn(${lua(args)})`;
}

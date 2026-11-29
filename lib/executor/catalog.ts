import { z } from "zod";
import { allTools } from "./vendor/tools";

export const executorTools = allTools().map((tool) => {
  let input = tool.input;
  if (input instanceof z.ZodObject && input.shape.agent) {
    input = input.extend({
      agent: input.shape.agent.describe(
        "Optional agent label. Namespaces the persistent VM alongside agentId; execution capacity is shared per target client.",
      ),
    });
  }
  let description = tool.description;
  if (["script", "script-fanout", "playbook-run"].includes(tool.name))
    description +=
      " Uplink adaptation: mcp is an in-script API over the existing JSON HTTP bridge. Parallel calls use up to four HTTP workers; there is no WebSocket or MCP server. Persistent VM access is exclusive per scope; concurrent calls return VM_BUSY.";
  if (tool.name === "execute-file")
    description =
      "Read a Luau file with readfile on the selected executor's workspace, then execute its contents on that same client. Uplink does not read the HTTP server's filesystem. Returns the first value or a handled runtime failure.";
  if (tool.name === "semantic-search-scripts")
    description +=
      " Uplink defaults to explicitly labeled local-token-hash similarity. Set UPLINK_EMBEDDINGS_URL and UPLINK_EMBEDDINGS_MODEL for a trained embeddings model. Endpoint failures are reported, never replaced by empty success.";
  if (["script", "script-fanout"].includes(tool.name))
    description = description
      .replace("with a single round-trip", "with bounded concurrent HTTP calls")
      .replace(
        "runs them all in parallel server-side",
        "runs them with bounded concurrency",
      );
  return {
    ...tool,
    input,
    description,
    requiresClient: ["list-roblox-windows", "screenshot-window"].includes(
      tool.name,
    )
      ? true
      : tool.requiresClient,
  };
});
export const toolMap = new Map(executorTools.map((tool) => [tool.name, tool]));
if (toolMap.size !== executorTools.length)
  throw new Error("Duplicate executor tool name");
export const nativeHostTools = new Set([
  "list-roblox-windows",
  "screenshot-window",
]);

export function toolDescriptor(tool: (typeof executorTools)[number]) {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    category: tool.category,
    mutatesState: !!tool.mutatesState,
    requiresClient: tool.requiresClient !== false,
    inputSchema: z.toJSONSchema(tool.input, {
      unrepresentable: "any",
      io: "input",
    }),
    requirements: tool.ai?.requiresCapabilities ?? [],
    availability: nativeHostTools.has(tool.name)
      ? {
          state: "native-host-required",
          reason:
            "Requires scripts/native-host-relay.mjs on the Roblox computer. Check nativeHost on the selected client; Uplink never executes OS commands on its HTTP server.",
        }
      : {
          state: tool.requiresClient === false ? "bridge" : "runtime-dependent",
          reason:
            "Executor primitives are checked on the target client; discovery is not proof of support.",
        },
  };
}

export function catalog(
  options: {
    query?: string;
    category?: string;
    cursor?: number;
    limit?: number;
    schemas?: boolean;
  } = {},
) {
  const query = (options.query ?? "").toLowerCase();
  const matches = executorTools.filter(
    (t) =>
      (!options.category || t.category === options.category) &&
      (!query ||
        `${t.name} ${t.title} ${t.description}`.toLowerCase().includes(query)),
  );
  const cursor = options.cursor ?? 0;
  const limit = options.limit ?? 50;
  const tools = matches.slice(cursor, cursor + limit).map((t) => {
    const { inputSchema, ...summary } = toolDescriptor(t);
    return options.schemas ? { ...summary, inputSchema } : summary;
  });
  return {
    total: executorTools.length,
    matched: matches.length,
    tools,
    nextCursor: cursor + limit < matches.length ? cursor + limit : null,
    categories: [...new Set(executorTools.map((t) => t.category))].map(
      (category) => ({
        category,
        count: executorTools.filter((t) => t.category === category).length,
      }),
    ),
  };
}

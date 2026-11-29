import { build } from "esbuild";
import { writeFile } from "node:fs/promises";
const bundle = await build({
  stdin: {
    contents: 'export * from "./lib/executor/catalog.ts"',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const { executorTools, toolDescriptor } = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
const counts = [...new Set(executorTools.map((t) => t.category))].map(
  (category) => ({
    category,
    count: executorTools.filter((t) => t.category === category).length,
  }),
);
let text =
  "# Executor tool inventory\n\nGenerated from the registered implementations with `node scripts/generate-tool-inventory.mjs`.\n\n";
text += `${executorTools.length} tools across ${counts.length} categories. Executor-dependent means the implementation runs on the selected runtime and checks its required APIs. The two Windows tools use the optional native relay. Availability is not a claim of live executor compatibility.\n\n`;
text +=
  "| Category | Tools |\n| --- | ---: |\n" +
  counts.map((c) => `| ${c.category} | ${c.count} |`).join("\n") +
  "\n\n";
text +=
  "| Tool | Category | Execution | Writes state |\n| --- | --- | --- | --- |\n";
for (const tool of executorTools) {
  const descriptor = toolDescriptor(tool);
  const execution =
    descriptor.availability.state === "native-host-required"
      ? "Windows relay"
      : tool.requiresClient === false
        ? "Bridge service"
        : "Executor";
  text += `| \`${tool.name}\` | ${tool.category} | ${execution} | ${tool.mutatesState ? "Yes" : "No"} |\n`;
}
text +=
  '\nUse `{ "action": "tools", "name": "tool-name" }` for the exact input schema and requirements.\n';
await writeFile("docs/EXECUTOR_TOOLS.md", text);

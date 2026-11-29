import { z } from "zod";
import { defineTool } from "../../application/tool/define-tool";

export default defineTool({
  name: "execute-file",
  title: "Execute a Luau file on the active client",
  description:
    "Read a Luau script from the executor workspace and execute its contents on the active Roblox client, " +
    "returning the first value the script returns (decoded automatically — `return` what you want back). " +
    "The path is relative to the connected executor workspace and is read through its readfile API. " +
    "No HTTP-server filesystem is exposed. Use run-luau when the source is already inline.",
  category: "Execution",
  mutatesState: true,
  input: z.object({
    path: z
      .string()
      .min(1)
      .describe("Path to a .lua/.luau file inside the executor workspace."),
    threadContext: z
      .number()
      .int()
      .optional()
      .describe(
        "Roblox thread identity to run under (e.g. 2 = game scripts, 8 = elevated). Server default if omitted.",
      ),
    timeoutMs: z
      .number()
      .int()
      .optional()
      .describe("Per-call deadline in milliseconds. Server default if omitted."),
  }),
  async execute({ path, threadContext, timeoutMs }, ctx) {
    let contents: string;
    try {
      contents = await ctx.host.fs.readText(path);
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause);
      return { data: { file: path, error }, isError: true };
    }

    const data = await ctx.runLuau(contents, {
      ...(threadContext !== undefined ? { threadContext } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    });
    return { data: { file: path, result: data } };
  },
});

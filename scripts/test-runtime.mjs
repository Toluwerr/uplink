Error.stackTraceLimit = 0;
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LuauState, CompileError } from "luau-web";
import { build } from "esbuild";
import {
  captureScript,
  enumerationScript,
  runNative,
} from "./native-host-relay.mjs";
assert.throws(
  () => captureScript({ processId: 1.2, output: "test.png" }),
  /positive integer/,
);
assert.ok(
  captureScript({ windowTitle: "O'Brien", output: "test.png" }).includes(
    "$wanted='O''Brien'",
  ),
);
assert.ok(enumerationScript().includes("RobloxPlayerBeta"));
if (process.platform !== "win32")
  await assert.rejects(runNative("list-roblox-windows"), /require Windows/);
const state = await LuauState.createAsync();
const source = readFileSync("public/client.lua", "utf8");
state.loadstring(source, "client.lua", true);
const beginning = source.indexOf("local function pack("),
  end = source.indexOf("local function emit(", beginning);
const packTest = `
local function ref(i) return "@mock" end
local function path(i) return {"Workspace", "Mock"} end
${source.slice(beginning, end)}
local large = string.rep("x", 20000)
assert(pack(large) == large, "Decompiled source was cut at the old 12KB limit")
local list = {} for i = 1, 400 do list[i] = {path = tostring(i), text = "script"} end
assert(#pack(list) == 400, "Script discovery was cut at the old 100-item limit")
local cycle = {} cycle.self = cycle
assert(pack(cycle).self.truncated == true)
assert(pack(0/0) == "nan" or type(pack(0/0)) == "string")
assert(pack(nil)["$type"] == "nil")
local limited = pack(string.rep("x", 1900000))
assert(limited.truncated == true and limited.reason == "strings")
return true
`;
const values = await state.loadstring(packTest, "serializer-tests", true)();
assert.equal(values[0], true);
const vmBlock = source.slice(
  source.indexOf('            if options.env == "vm"'),
  source.indexOf("            environment.print ="),
);
const vmTest = `
local virtualMachines, running = {}, {}
local failures = {}
local function postResult(job, ok, result) failures[#failures+1] = result.error end
local job = {id="first"}
local state = {}
local options = {env="vm", vmScope="agent-A"}
local environment,vmScope
local function choose()
 environment={}
 ${vmBlock}
 return environment
end
local a = choose() a.counter=7
virtualMachines["agent-A"].busy=nil
job={id="second"}
assert(choose().counter==7,"Persistent VM did not retain globals")
options.vmScope="agent-B" job={id="third"}
assert(choose().counter==nil,"Agent VMs leaked globals")
job={id="fourth"}
assert(choose()==nil and string.find(failures[1],"VM_BUSY"),"Concurrent VM use was not rejected")
virtualMachines["agent-A"].busy=nil
options={env="vm-reset",vmScope="agent-A"} job={id="fifth"}
assert(choose().counter==nil,"VM reset did not clear globals")
return true
`;
assert.equal((await state.loadstring(vmTest, "vm-tests", true)())[0], true);
const runtimeApiStart = source.indexOf("local function scripting("),
  runtimeApiEnd = source.indexOf(
    "local function capabilities(",
    runtimeApiStart,
  );
const rpcTest = `
local alive=true
local clientId,epoch="alpha","epoch"
local calls,reads,waits=0,0,0
local Http={JSONEncode=function(_,value) return "encoded error" end}
local DateTime={now=function() return {UnixTimestampMillis=0} end}
local task={wait=function() waits+=1 end,spawn=function(fn) fn() end}
local function send(body)
 if body.action=="tool" then
  calls+=1
  if calls==1 then return nil,503 end
  assert(body.idempotencyKey=="1" or calls>2,"Retries changed the RPC id")
  if body.name=="missing" then return nil,400,{message="unknown tool"} end
  return {id="child",pending=true},200
 end
 reads+=1
 return {pending=false,result={data={count=3}}},200
end
${source.slice(runtimeApiStart, runtimeApiEnd)}
local api=scripting({id="parent",lease="lease",deadline=999999,options={scriptToken="secret"}}, {cancelled=false})
assert(api.getPlayers().count==3 and calls==2 and reads==1,"RPC forwarding or retry failed")
assert(api.call("get-players",{}).count==3)
local result=api.all({players={"get-players",{}},other=function() return api.getPlayers() end})
assert(result.players.count==3 and result.other.count==3,"Parallel results did not retain keys")
api.call("missing",{})
error("RPC error was lost")
`;
await assert.rejects(
  async () => state.loadstring(rpcTest, "rpc-tests", true)(),
  /unknown tool/,
);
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
function sample(schema) {
  if (schema.default !== undefined) return schema.default;
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum[0];
  if (schema.anyOf || schema.oneOf)
    return sample(
      (schema.anyOf ?? schema.oneOf).find((x) => x.type !== "null") ?? {},
    );
  if (schema.type === "object") {
    const out = {};
    for (const name of schema.required ?? [])
      out[name] = ["source", "code"].includes(name)
        ? "return true"
        : name === "expression"
          ? "true"
          : sample(schema.properties?.[name] ?? {});
    return out;
  }
  if (schema.type === "array")
    return Array.from({ length: schema.minItems ?? 0 }, () =>
      sample(schema.items ?? {}),
    );
  if (schema.type === "integer" || schema.type === "number")
    return Math.max(
      schema.minimum ?? 1,
      schema.exclusiveMinimum !== undefined ? schema.exclusiveMinimum + 1 : 1,
    );
  if (schema.type === "boolean") return false;
  return "x".repeat(schema.minLength ?? 1);
}
const overrides = {
  "select-client": { clientId: "alpha" },
  "create-instance": { className: "Folder", parentPath: "game.Workspace" },
};
let snippets = 0,
  validated = 0;
const notSampled = [];
for (const tool of executorTools) {
  const args = overrides[tool.name] ?? sample(toolDescriptor(tool).inputSchema);
  const parsed = tool.input.safeParse(args);
  if (!parsed.success) {
    notSampled.push(tool.name);
    continue;
  }
  validated++;
  const stop = new Error("captured generated source");
  const ctx = new Proxy(
    {
      runLuau: async (code) => {
        state.loadstring(code, "tool:" + tool.name, true);
        snippets++;
        throw stop;
      },
      runLuauOn: async (id, code) => {
        state.loadstring(code, "tool:" + tool.name, true);
        snippets++;
        throw stop;
      },
      client: { id: "alpha" },
      signal: new AbortController().signal,
      tools: { list: () => [], find: () => null },
      clients: { list: () => [], get: () => undefined },
      session: {
        id: "agent",
        label: "Test",
        selection: {},
        resolve: () => ({ status: "none", reason: "no-clients" }),
        select: () => {},
        clear: () => {},
      },
      playbooks: {
        get: async () => null,
        list: async () => [],
        save: async (x) => x,
        delete: async () => false,
      },
      sessionLogger: { list: async () => [], read: async () => [] },
      semantic: {
        stats: () => ({
          indexed: false,
          documentCount: 0,
          model: null,
          dimensions: null,
        }),
        clear: () => {},
      },
      host: {
        fs: { readText: async () => "return true" },
        shell: { run: async () => ({ stdout: "[]", stderr: "", code: 0 }) },
      },
      invokeTool: async () => ({ data: {} }),
    },
    { get: (target, key) => target[key] },
  );
  try {
    await tool.execute(parsed.data, ctx);
  } catch (error) {
    if (error instanceof CompileError) throw error;
  }
}
assert.ok(
  validated === 289,
  `Insufficient schema coverage: ${validated}; ${notSampled.join(", ")}`,
);
assert.ok(snippets >= 230, `Insufficient generated Luau coverage: ${snippets}`);
state.destroy();
console.log(
  `PASS: actual Luau compilation, serializer budgets, VM persistence/isolation/reset/exclusion, HTTP RPC forwarding/retries/errors/parallel results; ${snippets} generated tool snippets compiled from ${validated} schema-valid fixtures.`,
);

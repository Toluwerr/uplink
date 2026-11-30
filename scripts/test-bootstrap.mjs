// Validate the new multi-transport bootstrap: client.lua parses, and the
// generated bootstrap string + dashboard snippet both parse as valid Luau.
import { LuauState, CompileError } from "luau-web";
import { readFileSync } from "node:fs";

const state = await LuauState.createAsync();
function check(name, code) {
  try {
    state.loadstring(code, name, true); // compile-only
    console.log("OK  ", name);
    return true;
  } catch (e) {
    console.log("FAIL", name, "-", e.message || e);
    return false;
  }
}

const clientLua = readFileSync("public/client.lua", "utf8");
let clientOk = check("public/client.lua", clientLua);

// Simulate what bootstrap() in client.lua returns
const base = "https://x102wadsp2c1-d.space-z.ai";
const token = 'up_b3duZXI.10e79e47dac7bef4a167961e1b5d64616ca4847455b8ea8b7cb58c5eb5ac9376';
const clientId = "up-1234567890";
const q = (s) => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
const bootstrapCode =
  'getgenv().Uplink={url=' + q(base) + ',token=' + q(token) + ',autoReconnect=true,clientId=' + q(clientId) + '}\n' +
  'local u=getgenv().Uplink.url.."/client.lua"\n' +
  'local b\n' +
  'local r=(syn and syn.request) or http_request or request or (fluxus and fluxus.request) or (http and http.request)\n' +
  'if type(r)=="function" then local ok,res=pcall(r,{Url=u,Method="GET"}) if ok and type(res)=="table" and type(res.Body)=="string" then b=res.Body end end\n' +
  'if not b then local ok,res=pcall(function() return game:HttpGet(u) end) if ok then b=res end end\n' +
  'assert(type(b)=="string" and #b>0,"[Uplink] could not download client.lua. If the error mentions CRYPT_E_REVOCATION_OFFLINE, open Windows Internet Options > Advanced and uncheck \\"Check for server certificate revocation\\", then run this again.")\n' +
  'loadstring(b)()';
let bootstrapOk = check("client.lua bootstrap() output", bootstrapCode);

// Simulate the dashboard snippet (what gets copied to clipboard)
const snippet = `getgenv().Uplink = {\n    url = ${JSON.stringify(base)},\n    token = ${JSON.stringify(token)},\n    autoReconnect = true\n}\nlocal u = getgenv().Uplink.url .. "/client.lua"\nlocal b\nlocal r = (syn and syn.request) or http_request or request or (fluxus and fluxus.request) or (http and http.request)\nif type(r) == "function" then\n    local ok, res = pcall(r, { Url = u, Method = "GET" })\n    if ok and type(res) == "table" and type(res.Body) == "string" then b = res.Body end\nend\nif not b then\n    local ok, res = pcall(function() return game:HttpGet(u) end)\n    if ok then b = res end\nend\nassert(type(b) == "string" and #b > 0, "[Uplink] could not download client.lua. If the error mentions CRYPT_E_REVOCATION_OFFLINE, open Windows Internet Options > Advanced and uncheck \\"Check for server certificate revocation\\", then run this again.")\nloadstring(b)()`;
let snippetOk = check("dashboard snippet", snippet);

if (!(clientOk && bootstrapOk && snippetOk)) process.exit(1);

// ---- Functional test: user's broken executor ----
// Scenario A: game:HttpGet raises CRYPT_E_REVOCATION_OFFLINE but executor `request` works.
// Scenario B: both transports fail -> assert fires with the guidance message.
async function runScenario(name, requestImpl, gameImpl) {
  // luau-web globals are readonly and table interop is lossy: inject the
  // executor environment via LOCALS and report results as concatenated strings.
  const prelude = `
    local __log = ""
    local function note(s) __log = __log .. s .. "|" end
    local __env = {}
    local function getgenv() return __env end
    local function loadstring(src) note("LOADSTRING") return function() end end
    ${requestImpl}
    ${gameImpl}
  `;
  const chunk = prelude + "\n" + bootstrapCode + "\nreturn __log";
  try {
    const fn = state.loadstring(chunk, name, true);
    const log = await fn();
    return { log: String(log) };
  } catch (e) {
    return { assertError: String(e.message || e) };
  }
}

const logA = await runScenario(
  "scenarioA-request-works",
  `local function request(opts)
     note("REQ:" .. opts.Url)
     return {StatusCode = 200, Body = "-- uplink client body"}
   end`,
  `local game = setmetatable({}, {__index = function() note("HTTPGET-CALLED") return nil end})`,
);
const aOk =
  logA.log.includes("REQ:" + base + "/client.lua") &&
  logA.log.includes("LOADSTRING") &&
  !logA.log.includes("HTTPGET-CALLED");
console.log(aOk ? "OK   scenario A: executor request transport used, client.lua fetched, loaded; broken HttpGet never needed" : "FAIL scenario A: " + JSON.stringify(logA));

const logB = await runScenario(
  "scenarioB-both-broken",
  `local function request(opts) return nil end`,
  `local game = {HttpGet = function() return nil end}`,
);
const bOk =
  logB && logB.assertError && logB.assertError.includes("CRYPT_E_REVOCATION_OFFLINE") &&
  logB.assertError.includes("Check for server certificate revocation");
console.log(bOk ? "OK   scenario B: both transports fail -> actionable assert message" : "FAIL scenario B: " + JSON.stringify(logB));

const logC = await runScenario(
  "scenarioC-httpget-only",
  `local function nothing() end`, // no request global available
  `local game = {HttpGet = function(_, u) note("HTTPGET:" .. u) return "-- uplink client body" end}`,
);
const cOk = logC.log.includes("HTTPGET:" + base + "/client.lua") && logC.log.includes("LOADSTRING");
console.log(cOk ? "OK   scenario C: no executor request -> falls back to game:HttpGet cleanly" : "FAIL scenario C: " + JSON.stringify(logC));

state.destroy();
if (!(aOk && bOk && cOk)) process.exit(1);
console.log("ALL VALID");

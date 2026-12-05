-- Uplink client (protocol uplink/3)
-- HTTP transport order: request / http_request / syn.request / fluxus.request / http.request.
-- The executor-native request function is preferred over game:HttpGet because some
-- Windows setups fail schannel certificate revocation checks (CRYPT_E_REVOCATION_OFFLINE);
-- game:HttpGet is only the fallback in the bootstrap snippet, never here.
local G = (getgenv and getgenv()) or _G
if type(G.__UplinkStop) == "function" then pcall(G.__UplinkStop) end
if type(G.__GameLinkCleanup) == "function" then pcall(G.__GameLinkCleanup) end
local config = G.Uplink
if type(config) ~= "table" and type(G.GameLinkBase) == "string" then config = {url = G.GameLinkBase, token = G.GameLinkToken} end
assert(type(config) == "table" and type(config.url) == "string" and type(config.token) == "string", "Copy a new client snippet from the dashboard")
local base = config.url:gsub("/+$", "")
assert(base:match("^https?://[^/%s]+$"), "Invalid bridge address")
local function log(message)
    pcall(function() print("[Uplink] " .. message) end)
    if type(rconsoleprint) == "function" then pcall(rconsoleprint, "[Uplink] " .. message .. "\n") end
end
log("connecting to " .. base)
local requestHttp = request or http_request or (syn and syn.request) or (fluxus and fluxus.request) or (http and http.request)
assert(type(requestHttp) == "function", "This executor does not support HTTP requests")
assert(type(loadstring) == "function" and type(setfenv) == "function", "This executor requires loadstring and setfenv for evaluations")
local Http = game:GetService("HttpService")
local Players = game:GetService("Players")
local Run = game:GetService("RunService")
local World = game:GetService("Workspace")
local player = Players.LocalPlayer
local function stableClientId()
    local persisted
    pcall(function()
        if type(isfile) == "function" and type(readfile) == "function" and type(writefile) == "function" then
            local path = "uplink-id.txt"
            if isfile(path) then
                local content = readfile(path)
                if type(content) == "string" and #content >= 8 and #content <= 180 then persisted = content end
            end
            if not persisted then
                persisted = "up-" .. Http:GenerateGUID(false)
                writefile(path, persisted)
            end
        end
    end)
    if type(persisted) == "string" and #persisted >= 8 then return persisted end
    return "roblox-" .. tostring(player.UserId)
end
local clientId = config.clientId or stableClientId()
local function bootstrap()
    return 'getgenv().Uplink={url=' .. string.format("%q", base) .. ',token=' .. string.format("%q", config.token) .. ',autoReconnect=true,clientId=' .. string.format("%q", clientId) .. '}\n'
        .. 'local u=getgenv().Uplink.url.."/client.lua"\n'
        .. 'local b\n'
        .. 'local r=(syn and syn.request) or http_request or request or (fluxus and fluxus.request) or (http and http.request)\n'
        .. 'if type(r)=="function" then local ok,res=pcall(r,{Url=u,Method="GET"}) if ok and type(res)=="table" and type(res.Body)=="string" then b=res.Body end end\n'
        .. 'if not b then local ok,res=pcall(function() return game:HttpGet(u) end) if ok then b=res end end\n'
        .. 'assert(type(b)=="string" and #b>0,"[Uplink] could not download client.lua. If the error mentions CRYPT_E_REVOCATION_OFFLINE, open Windows Internet Options > Advanced and uncheck \\"Check for server certificate revocation\\", then run this again.")\n'
        .. 'loadstring(b)()'
end
local function installAutoConnect()
    if config.autoReconnect == false then return end
    pcall(function()
        if type(writefile) ~= "function" or type(isfolder) ~= "function" or type(makefolder) ~= "function" then return end
        if not isfolder("autoexec") then pcall(makefolder, "autoexec") end
        if not isfolder("autoexec") then return end
        local path = "autoexec/uplink.lua"
        local current = nil
        pcall(function()
            if type(readfile) == "function" and type(isfile) == "function" and isfile(path) then current = readfile(path) end
        end)
        local code = bootstrap()
        if current ~= code then
            writefile(path, code)
            log("auto-connect saved to autoexec/uplink.lua")
        end
    end)
end
installAutoConnect()
local epoch = Http:GenerateGUID(false)
local alive = true
local registered = false
local announced = false
local running = {}
local virtualMachines = {}
local connections = {}
local watches = {}
local pending = {}
local refs = setmetatable({}, {__mode = "v"})
local reverse = setmetatable({}, {__mode = "k"})
local fpsDelta = 1 / 60
local started = os.clock()
local function track(connection) connections[#connections + 1] = connection return connection end
local function ref(instance)
    if not reverse[instance] then local id = "@" .. Http:GenerateGUID(false) reverse[instance] = id refs[id] = instance end
    return reverse[instance]
end
local function path(instance)
    local out = {}
    while instance and instance ~= game do table.insert(out, 1, instance.Name) instance = instance.Parent end
    return out
end
local function pack(value, depth, seen, budget)
    depth = depth or 0
    seen = seen or {}
    budget = budget or {nodes = 0, strings = 0}
    budget.nodes = budget.nodes + 1
    if budget.nodes > 30000 then return {truncated = true, reason = "nodes"} end
    if depth > 14 then return {truncated = true, reason = "depth"} end
    local kind = typeof(value)
    if kind == "nil" then return {['$type'] = "nil"} end
    if kind == "string" then budget.strings = budget.strings + #value if #value > 1800000 or budget.strings > 3000000 then return {truncated = true, reason = "strings", bytes = #value, text = value:sub(1, 2000)} end return value end
    if kind == "boolean" then return value end
    if kind == "number" then return value == value and math.abs(value) < math.huge and value or tostring(value) end
    if kind == "Instance" then return {['$type'] = "Instance", ref = ref(value), path = path(value), class = value.ClassName, name = value.Name} end
    if kind == "Vector3" then return {['$type'] = "Vector3", x = value.X, y = value.Y, z = value.Z} end
    if kind == "Color3" then return {['$type'] = "Color3", r = value.R, g = value.G, b = value.B} end
    if kind == "CFrame" then return {['$type'] = "CFrame", components = {value:GetComponents()}} end
    if kind ~= "table" then return {['$type'] = kind, value = tostring(value)} end
    if seen[value] then return {truncated = true, reason = "circular"} end
    seen[value] = true
    local length = #value
    local count = 0
    local array = length > 0
    for key in pairs(value) do count = count + 1 if type(key) ~= "number" or key % 1 ~= 0 or key < 1 or key > length then array = false end end
    local out = {}
    if array and count == length then for i = 1, math.min(length, 5000) do out[i] = pack(value[i], depth + 1, seen, budget) end if length > 5000 then out[#out + 1] = {truncated = true, remaining = length - 5000} end
    else count = 0 for key, item in pairs(value) do count = count + 1 if count > 5000 then out._truncated = true break end out[tostring(key)] = pack(item, depth + 1, seen, budget) end end
    seen[value] = nil
    return out
end
local function emit(kind, value)
    if #pending >= 60 then return end
    local data = pack(value)
    local ok, encoded = pcall(Http.JSONEncode, Http, data)
    if not ok then return end
    if #encoded > 5000 then data = {truncated = true, preview = encoded:sub(1, 3000)} end
    pending[#pending + 1] = {kind = kind, data = data}
end
local function send(body)
    local ok, payload = pcall(Http.JSONEncode, Http, body)
    if not ok then return nil, 0 end
    local success, response = pcall(requestHttp, {Url = base .. "/api/client", Method = "POST", Headers = {["Content-Type"] = "application/json", ["Authorization"] = "Bearer " .. config.token}, Body = payload})
    if not success or type(response) ~= "table" then return nil, 0 end
    local decoded, value = pcall(Http.JSONDecode, Http, response.Body or "")
    if decoded and type(value) == "table" and value.ok then return value.data, response.StatusCode end
    return nil, response.StatusCode, type(value) == "table" and value.error
end
local function resolve(input)
    if typeof(input) == "Instance" then return input end
    if type(input) == "string" and input:sub(1, 1) == "@" then assert(refs[input], "Instance reference expired; inspect the instance again") return refs[input] end
    local parts = input
    if type(input) == "string" then parts = {} for part in input:gmatch("[^.]+") do if part ~= "game" then parts[#parts + 1] = part end end end
    assert(type(parts) == "table", "Use a dot path, a path array, or an instance reference")
    local object = game
    for _, part in ipairs(parts) do object = object:FindFirstChild(tostring(part)) assert(object, "Instance path not found: " .. tostring(part)) end
    return object
end
local function describe(input)
    local object = resolve(input)
    local out = pack(object)
    out.properties = {}
    for _, key in ipairs({"Name", "Position", "Size", "CFrame", "Color", "Transparency", "Anchored", "CanCollide", "Text", "Visible", "Value", "Enabled"}) do pcall(function() out.properties[key] = pack(object[key]) end) end
    out.attributes = pack(object:GetAttributes())
    out.children = {}
    for i, child in ipairs(object:GetChildren()) do if i > 100 then out.children[#out.children + 1] = {truncated = true} break end out.children[#out.children + 1] = pack(child) end
    return out
end
local function snapshot()
    local character = player.Character
    local root = character and character:FindFirstChild("HumanoidRootPart")
    local humanoid = character and character:FindFirstChildOfClass("Humanoid")
    local camera = World.CurrentCamera
    local out = {game = {placeId = game.PlaceId, universeId = game.GameId, jobId = game.JobId, players = #Players:GetPlayers()}, player = {name = player.Name, displayName = player.DisplayName, userId = player.UserId, team = player.Team and player.Team.Name}, character = {health = humanoid and humanoid.Health, maxHealth = humanoid and humanoid.MaxHealth, position = root and pack(root.Position), state = humanoid and tostring(humanoid:GetState())}, performance = {fps = math.floor(1 / math.max(.001, fpsDelta)), uptime = math.floor(os.clock() - started)}, camera = camera and {position = pack(camera.CFrame), fieldOfView = camera.FieldOfView}, watches = 0}
    for _ in pairs(watches) do out.watches = out.watches + 1 end
    pcall(function() out.performance.memoryMb = math.floor(game:GetService("Stats"):GetTotalMemoryUsageMb()) end)
    return out
end
local function unwatch(id)
    local watch = watches[id]
    if not watch then return false end
    for _, connection in ipairs(watch) do pcall(function() connection:Disconnect() end) end
    watches[id] = nil
    return true
end
local function watch(input, options)
    local object = resolve(input)
    options = options or {}
    local count = 0 for _ in pairs(watches) do count = count + 1 end
    assert(count < 32, "The client already has 32 watches")
    local id = Http:GenerateGUID(false)
    local links = {}
    watches[id] = links
    for index, key in ipairs(options.properties or {"Name"}) do
        if index > 16 then break end
        links[#links + 1] = object:GetPropertyChangedSignal(key):Connect(function() pcall(function() emit("watch", {watchId = id, instance = pack(object), property = key, value = pack(object[key])}) end) end)
    end
    if options.children then
        links[#links + 1] = object.ChildAdded:Connect(function(child) emit("watch", {watchId = id, change = "child_added", instance = pack(child)}) end)
        links[#links + 1] = object.ChildRemoved:Connect(function(child) emit("watch", {watchId = id, change = "child_removed", instance = pack(child)}) end)
    end
    links[#links + 1] = object.Destroying:Connect(function() emit("watch", {watchId = id, change = "destroyed"}) unwatch(id) end)
    return id
end
local function postResult(job, ok, result, state)
    local body = {action = "result", clientId = clientId, epoch = epoch, id = job.id, lease = job.lease, ok = ok, result = result, state = state}
    local success, encoded = pcall(Http.JSONEncode, Http, body)
    if not success then body.result = {error = "The result could not be serialized"} body.ok = false
    elseif #encoded > 4000000 then body.result = {truncated = true, preview = encoded:sub(1, 120000)} end
    for attempt = 1, 3 do local value = send(body) if value then return end task.wait(attempt) end
end
local function scripting(job, state)
    local sequence = 0
    local function call(name, arguments)
        assert(type(name) == "string", "Tool name must be a string")
        sequence = sequence + 1
        local key = tostring(sequence)
        local body = {action = "tool", clientId = clientId, epoch = epoch, parentRequest = job.id, lease = job.lease, scriptToken = job.options.scriptToken, name = name, arguments = arguments or {}, idempotencyKey = key, waitMs = 0}
        local value, status, failure
        for attempt = 1, 3 do
            assert(not state.cancelled and alive, "Request cancelled")
            value, status, failure = send(body)
            if value or (status >= 400 and status < 500) then break end
            task.wait(.1 * attempt)
        end
        assert(value, failure and failure.message or ("Tool request failed: HTTP " .. tostring(status)))
        while value.pending do
            assert(not state.cancelled and alive, "Request cancelled")
            assert(DateTime.now().UnixTimestampMillis < job.deadline, "Script deadline elapsed")
            task.wait(.08)
            local nextValue, nextStatus, nextFailure = send({action = "tool-result", clientId = clientId, epoch = epoch, id = value.id, waitMs = 0})
            if nextValue then value = nextValue
            elseif nextStatus >= 400 and nextStatus < 500 then error(nextFailure and nextFailure.message or "Tool result unavailable", 0) end
        end
        local result = value.result or {}
        if result.isError then
            local detail = result.data and result.data.error
            error(type(detail) == "table" and (detail.message or Http:JSONEncode(detail)) or tostring(detail or "Tool failed"), 0)
        end
        return result.data
    end
    local function parallel(spec)
        assert(type(spec) == "table", "Use a table of calls or functions")
        local entries = {}
        for key, value in pairs(spec) do entries[#entries + 1] = {key = key, value = value} end
        assert(#entries <= 16, "At most 16 parallel calls are allowed")
        local cursor, remaining = 0, #entries
        local values, errors = {}, {}
        for _ = 1, math.min(4, #entries) do
            task.spawn(function()
                while true do
                    cursor = cursor + 1
                    local entry = entries[cursor]
                    if not entry then break end
                    local ok, value = pcall(function()
                        local item = entry.value
                        if type(item) == "function" then return item() end
                        if type(item) == "string" then return call(item, {}) end
                        assert(type(item) == "table", "Use a tool name, {name, arguments}, or function")
                        return call(item.name or item[1], item.arguments or item[2] or {})
                    end)
                    if ok then values[entry.key] = value else errors[entry.key] = tostring(value) end
                    remaining = remaining - 1
                end
            end)
        end
        while remaining > 0 do assert(not state.cancelled and alive, "Request cancelled") task.wait(.02) end
        if next(errors) then error("Parallel tool failure: " .. Http:JSONEncode(errors), 0) end
        return values
    end
    return setmetatable({call = call, all = parallel, parallel = parallel,
        defer = function(name, arguments) return function() return call(name, arguments) end end,
        help = function(name) return call("tool-schema", name and {name = name} or {}) end},
        {__index = function(_, name) return function(arguments) return call(name:gsub("%u", function(c) return "-" .. c:lower() end), arguments) end end})
end
local function capabilities()
    local out = {evaluate = true, cancellation = type(task.cancel) == "function", watches = true, toolRuntime = true, persistentVm = true, nestedTools = true}
    local environment = getfenv(0)
    for _, name in ipairs({"loadstring", "setfenv", "getfenv", "decompile", "getgc", "getreg", "getrenv", "getsenv", "getscripts", "getloadedmodules", "getscriptclosure", "getscriptbytecode", "getnilinstances", "getinstances", "hookfunction", "hookmetamethod", "restorefunction", "clonefunction", "newcclosure", "getrawmetatable", "setrawmetatable", "getnamecallmethod", "setreadonly", "isreadonly", "getconnections", "firesignal", "getcallbackvalue", "fireclickdetector", "fireproximityprompt", "firetouchinterest", "readfile", "writefile", "appendfile", "listfiles", "isfile", "isfolder", "makefolder", "delfile", "delfolder", "loadfile", "getcustomasset", "getactors", "getactorstates", "getluastate", "run_on_actor", "create_comm_channel", "getthreadidentity", "setthreadidentity", "mouse1click", "keypress", "setclipboard"}) do
        out[name] = type(environment[name] or G[name]) == "function"
    end
    for _, name in ipairs({"Drawing", "crypt", "WebSocket", "raknet", "debug"}) do
        local object = environment[name] or G[name]
        out[name] = type(object) == "table"
        if type(object) == "table" then for key, value in pairs(object) do if type(value) == "function" then out[name .. "." .. tostring(key)] = true end end end
    end
    out.request = type(requestHttp) == "function"
    out.source = out.decompile
    out.teleport = type(queue_on_teleport or queueonteleport or (syn and syn.queue_on_teleport)) == "function"
    return out
end
local function execute(job)
    if running[job.id] then return end
    local state = {cancelled = false, job = job}
    running[job.id] = state
    state.thread = task.spawn(function()
        local logs = {}
        local vmScope
        local ctx = {resolve = resolve, describe = describe, snapshot = snapshot, watch = watch, unwatch = unwatch, emit = function(value) emit("context", value) end}
        ctx.checkpoint = function() assert(not state.cancelled and alive, "Request cancelled") assert(DateTime.now().UnixTimestampMillis < job.deadline, "Request deadline elapsed") end
        ctx.sleep = function(seconds) local untilTime = os.clock() + math.clamp(tonumber(seconds) or 0, 0, 300) repeat ctx.checkpoint() task.wait(math.min(.1, math.max(0, untilTime - os.clock()))) until os.clock() >= untilTime end
        local function log(level, ...)
            if #logs >= 100 then return end
            local values = {} for i, value in ipairs({...}) do values[i] = tostring(value):sub(1, 2000) end
            logs[#logs + 1] = {level = level, message = table.concat(values, "\t")}
        end
        local chunk, syntaxError = loadstring("return function(ctx)\n" .. job.code .. "\nend", "Bridge_" .. job.id)
        local beginning = os.clock()
        local ok, value
        if chunk then
            local options = job.options or {}
            local environment = setmetatable({}, {__index = getfenv(0)})
            if options.env == "vm" or options.env == "vm-reset" then
                vmScope = options.vmScope or "default"
                local vm = virtualMachines[vmScope]
                if vm and vm.busy then
                    postResult(job, false, {error = "VM_BUSY: another evaluation owns this agent VM"}) running[job.id] = nil return
                end
                if options.env == "vm-reset" then virtualMachines[vmScope] = nil vm = nil end
                if not vm then
                    local count = 0 for _ in pairs(virtualMachines) do count = count + 1 end
                    if count >= 32 then
                        postResult(job, false, {error = "VM_LIMIT: reset an unused agent VM"}) running[job.id] = nil return
                    end
                    vm = {environment = environment} virtualMachines[vmScope] = vm
                end
                environment = vm.environment vm.busy = job.id
                state.vmScope = vmScope
            end
            environment.print = function(...) log("print", ...) end
            environment.warn = function(...) log("warn", ...) end
            environment.mcp = options.scriptToken and scripting(job, state) or nil
            local setIdentity = setthreadidentity or setidentity or (syn and syn.set_thread_identity)
            local getIdentity = getthreadidentity or getidentity or (syn and syn.get_thread_identity)
            local oldIdentity
            if options.threadContext ~= nil then
                if type(setIdentity) ~= "function" then
                    if vmScope then virtualMachines[vmScope].busy = nil end
                    postResult(job, false, {error = "setthreadidentity is unavailable"}) running[job.id] = nil return
                end
                if type(getIdentity) == "function" then pcall(function() oldIdentity = getIdentity() end) end
                local changed, identityError = pcall(setIdentity, options.threadContext)
                if not changed then
                    if vmScope then virtualMachines[vmScope].busy = nil end
                    postResult(job, false, {error = tostring(identityError)}) running[job.id] = nil return
                end
            end
            setfenv(chunk, environment)
            local compiled, fn = pcall(chunk)
            if compiled then
                local returns
                ok, value = pcall(function() returns = table.pack(fn(ctx)) return returns end)
                if ok then local out = {} for i = 1, returns.n do out[i] = pack(returns[i]) end value = out end
            else ok, value = false, fn end
            if oldIdentity then pcall(setIdentity, oldIdentity) end
            if vmScope then virtualMachines[vmScope].busy = nil end
        else ok, value = false, syntaxError end
        if not state.cancelled then postResult(job, ok, ok and {values = value, output = logs, durationMs = math.floor((os.clock() - beginning) * 1000)} or {error = tostring(value), output = logs}, nil) end
        running[job.id] = nil
    end)
    task.delay(math.max(0, (job.deadline - DateTime.now().UnixTimestampMillis) / 1000), function()
        if running[job.id] ~= state then return end
        state.cancelled = true
        pcall(task.cancel, state.thread)
        if state.vmScope and virtualMachines[state.vmScope] then virtualMachines[state.vmScope].busy = nil end
        running[job.id] = nil
        postResult(job, false, {error = "Client request deadline elapsed; applied changes were not reversed"}, "cancelled")
    end)
end
G.__UplinkStop = function()
    if not alive then return end
    alive = false
    if announced then log("disconnected") end
    for id, state in pairs(running) do state.cancelled = true pcall(task.cancel, state.thread) running[id] = nil end
    for id in pairs(watches) do unwatch(id) end
    for _, connection in ipairs(connections) do pcall(function() connection:Disconnect() end) end
    task.spawn(function() send({action = "disconnect", clientId = clientId, epoch = epoch}) end)
end
G.__GameLinkCleanup = G.__UplinkStop
track(Run.Heartbeat:Connect(function(dt) fpsDelta = fpsDelta * .9 + dt * .1 end))
track(player.OnTeleport:Connect(function(status)
    if status ~= Enum.TeleportState.Started then return end
    local queue = queue_on_teleport or queueonteleport or (syn and syn.queue_on_teleport)
    if config.autoReconnect ~= false and type(queue) == "function" then
        pcall(queue, bootstrap())
    end
end))
task.spawn(function()
    local failures = 0
    local degraded = false
    while alive do
        if not registered then
            local name = game.Name
            pcall(function() name = game:GetService("MarketplaceService"):GetProductInfo(game.PlaceId).Name end)
            local value, status, failure = send({action = "register", clientId = clientId, epoch = epoch, name = player.DisplayName, info = {username = player.Name, userId = player.UserId, displayName = player.DisplayName, experience = name, placeId = game.PlaceId, jobId = game.JobId, executor = identifyexecutor and identifyexecutor() or "unknown", runtime = "3.1.0"}, capabilities = capabilities()})
            registered = value ~= nil
            if registered then
                if not announced or degraded then log("connected as " .. player.DisplayName .. " (" .. name .. ")") end
                announced = true degraded = false
            elseif status ~= 401 and status ~= 403 then
                if not degraded then
                    degraded = true
                    log("connection failed (HTTP " .. tostring(status) .. ")" .. (failure and failure.message and ": " .. tostring(failure.message) or "") .. "; retrying")
                end
            end
            if status == 401 or status == 403 then
                log(failure and failure.code == "CLIENT_REVOKED" and "unlinked from the dashboard; run the snippet again to reconnect" or "token rejected; copy a fresh snippet from the dashboard")
                G.__UplinkStop() break
            end
        end
        local interval = 1000
        if registered then
            local active, nested = 0, 0 for _, state in pairs(running) do if state.job.lane == "nested" then nested = nested + 1 else active = active + 1 end end
            local events = pending pending = {}
            local value, status, failure = send({action = "poll", clientId = clientId, epoch = epoch, context = snapshot(), events = events, capacity = math.max(0, 2 - active), nestedCapacity = math.max(0, 2 - nested)})
            if value then
                failures = 0 interval = value.intervalMs or 1000
                if degraded then degraded = false log("connection restored") end
                for _, id in ipairs(value.cancel or {}) do
                    local state = running[id]
                    if state then state.cancelled = true pcall(task.cancel, state.thread) if state.vmScope and virtualMachines[state.vmScope] then virtualMachines[state.vmScope].busy = nil end postResult(state.job, false, {error = "Request cancelled; applied changes were not reversed"}, "cancelled") running[id] = nil end
                end
                for _, job in ipairs(value.requests or {}) do execute(job) end
            else
                failures = failures + 1
                for _, item in ipairs(events) do if #pending < 60 then pending[#pending + 1] = item end end
                if status == 409 then registered = false end
                if status == 401 or status == 403 then
                    log(failure and failure.code == "CLIENT_REVOKED" and "unlinked from the dashboard; run the snippet again to reconnect" or "token rejected; copy a fresh snippet from the dashboard")
                    G.__UplinkStop() break
                end
                if not degraded then
                    degraded = true
                    log("connection lost (HTTP " .. tostring(status) .. "); retrying")
                end
            end
        else failures = failures + 1 end
        task.wait(failures > 2 and math.min(15, failures) or interval / 1000)
    end
end)
return {protocol = "uplink/3", clientId = clientId, stop = G.__UplinkStop}


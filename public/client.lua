local Global = (getgenv and getgenv()) or _G
if type(Global.__GameLinkCleanup) == "function" then pcall(Global.__GameLinkCleanup) end
local Players = game:GetService("Players")
local HttpService = game:GetService("HttpService")
local RunService = game:GetService("RunService")
local Workspace = game:GetService("Workspace")
local LocalPlayer = Players.LocalPlayer
local requestFn = request or http_request or (syn and syn.request)
assert(requestFn, "Uplink needs HTTP request support")
local BASE = tostring(Global.GameLinkBase or ""):gsub("/+$", "")
local TOKEN = tostring(Global.GameLinkToken or "")
assert(BASE:match("^https://[^/%s]+$") and #TOKEN > 0, "Copy the latest setup snippet from Uplink")
local sid = "up-" .. tostring(LocalPlayer.UserId) .. "-" .. HttpService:GenerateGUID(false)
local running = true
local linked = false
local active = 0
local connections = {}
local events = {}
local logs = {}
local dropped = 0
local started = os.clock()
local frameTime = 1 / 60
local Tools = {}
Global.__UplinkTools = Tools
local function track(c) connections[#connections + 1] = c return c end
local function serialize(v, depth, seen)
    depth = depth or 0
    seen = seen or {}
    if depth > 6 then return "..." end
    local kind = typeof(v)
    if kind == "nil" then return nil end
    if kind == "boolean" then return v end
    if kind == "number" then return v == v and math.abs(v) < math.huge and v or tostring(v) end
    if kind == "string" then return v:sub(1, 12000) end
    if kind == "Instance" then return {path = v:GetFullName(), class = v.ClassName} end
    if kind == "Vector3" then return {x = v.X, y = v.Y, z = v.Z} end
    if kind == "CFrame" then return {v:GetComponents()} end
    if kind == "Color3" then return {r = v.R, g = v.G, b = v.B} end
    if kind ~= "table" then return tostring(v) end
    if seen[v] then return "<circular>" end
    seen[v] = true
    local out = {}
    local count = 0
    for k, item in pairs(v) do
        count = count + 1
        if count > 150 then break end
        out[type(k) == "number" and k or tostring(k)] = serialize(item, depth + 1, seen)
    end
    seen[v] = nil
    return out
end
local function enqueue(kind, data)
    if #events >= 100 then dropped = dropped + 1 return end
    local value = serialize(data)
    local ok, encoded = pcall(HttpService.JSONEncode, HttpService, value)
    if not ok then return end
    if #encoded > 1800 then value = {remote = data.remote, method = data.method, truncated = true, preview = encoded:sub(1, 1200)} end
    events[#events + 1] = {kind = kind, data = value, t = DateTime.now().UnixTimestampMillis}
end
local function http(method, path, payload)
    local headers = {["x-link-token"] = TOKEN, ["Content-Type"] = "application/json"}
    local ok, response = pcall(requestFn, {Url = BASE .. path, Method = method, Headers = headers, Body = payload and HttpService:JSONEncode(payload) or nil})
    if not ok or type(response) ~= "table" then return false, "HTTP request failed" end
    return response.StatusCode >= 200 and response.StatusCode < 300, tostring(response.Body or ""), response.StatusCode
end
local function limit(v, fallback, max) return math.clamp(tonumber(v) or fallback, 1, max or 100) end
local function find(path)
    if typeof(path) == "Instance" then return path end
    path = tostring(path or "")
    if path == "game" or path == "Game" then return game end
    path = path:gsub("^[Gg]ame[./]", "")
    local current = game
    for part in path:gmatch("[^./]+") do
        current = current:FindFirstChild(part)
        if not current then break end
    end
    if current and current ~= game then return current end
    return game:FindFirstChild(path, true)
end
local function mustFind(path)
    local obj = find(path)
    assert(obj, "Instance not found: " .. tostring(path))
    return obj
end
local function coerce(v)
    if type(v) ~= "string" then return v end
    local x, y, z = v:match("^V3%(([-%d.]+),%s*([-%d.]+),%s*([-%d.]+)%)$")
    if x then return Vector3.new(tonumber(x), tonumber(y), tonumber(z)) end
    x, y, z = v:match("^CF%(([-%d.]+),%s*([-%d.]+),%s*([-%d.]+)%)$")
    if x then return CFrame.new(tonumber(x), tonumber(y), tonumber(z)) end
    if v:sub(1, 4) == "num:" then return tonumber(v:sub(5)) end
    if v:sub(1, 5) == "bool:" then return v:sub(6) == "true" end
    if v:sub(1, 5) == "inst:" then return mustFind(v:sub(6)) end
    return v
end
local function player(name)
    name = tostring(name or ""):lower()
    for _, p in ipairs(Players:GetPlayers()) do
        if p.Name:lower() == name or p.DisplayName:lower() == name or tostring(p.UserId) == name then return p end
    end
    for _, p in ipairs(Players:GetPlayers()) do
        if p.Name:lower():sub(1, #name) == name then return p end
    end
    error("Player not found: " .. name)
end
local function playerInfo(p)
    local c = p.Character
    local root = c and c:FindFirstChild("HumanoidRootPart")
    local hum = c and c:FindFirstChildOfClass("Humanoid")
    local localRoot = LocalPlayer.Character and LocalPlayer.Character:FindFirstChild("HumanoidRootPart")
    local inventory = {}
    local folders = {}
    if c then folders[#folders + 1] = c end
    local backpack = p:FindFirstChildOfClass("Backpack")
    if backpack then folders[#folders + 1] = backpack end
    for _, folder in ipairs(folders) do
        for _, item in ipairs(folder:GetChildren()) do if item:IsA("Tool") then inventory[#inventory + 1] = item.Name end end
    end
    local stats = {}
    local leaderstats = p:FindFirstChild("leaderstats")
    if leaderstats then for _, v in ipairs(leaderstats:GetChildren()) do pcall(function() stats[v.Name] = serialize(v.Value) end) end end
    return {name = p.Name, displayName = p.DisplayName, userId = p.UserId, team = p.Team and p.Team.Name, health = hum and hum.Health, maxHealth = hum and hum.MaxHealth, position = root and serialize(root.Position), velocity = root and serialize(root.AssemblyLinearVelocity), distance = root and localRoot and math.floor((root.Position - localRoot.Position).Magnitude), tools = inventory, leaderstats = stats}
end
Tools["get-client"] = function()
    local result = {player = LocalPlayer.Name, userId = LocalPlayer.UserId, fps = math.floor(1 / math.max(frameTime, .001)), uptime = os.clock() - started, executor = identifyexecutor and identifyexecutor() or "unknown", capabilities = {decompile = type(decompile) == "function", hookmetamethod = type(hookmetamethod) == "function", request = true}}
    pcall(function() result.memoryMb = game:GetService("Stats"):GetTotalMemoryUsageMb() end)
    pcall(function() result.ping = game:GetService("Stats").Network.ServerStatsItem["Data Ping"]:GetValue() end)
    return result
end
Tools["console-logs"] = function(a)
    local out = {}
    for i = math.max(1, #logs - limit(a.limit, 40, 100) + 1), #logs do out[#out + 1] = logs[i] end
    return out
end
Tools["get-game"] = function()
    local out = {placeId = game.PlaceId, universeId = game.GameId, jobId = game.JobId, name = game.Name, players = #Players:GetPlayers(), maxPlayers = Players.MaxPlayers}
    pcall(function() out.product = game:GetService("MarketplaceService"):GetProductInfo(game.PlaceId) end)
    return out
end
Tools["get-players"] = function()
    local out = {}
    for _, p in ipairs(Players:GetPlayers()) do out[#out + 1] = playerInfo(p) end
    table.sort(out, function(a, b) return (a.distance or math.huge) < (b.distance or math.huge) end)
    return out
end
Tools["get-player"] = function(a) return playerInfo(player(a.user)) end
Tools["list-nearby-players"] = function(a)
    local out = {}
    for _, p in ipairs(Tools["get-players"]()) do if p.userId ~= LocalPlayer.UserId and p.distance and p.distance <= (tonumber(a.radius) or 100) then out[#out + 1] = p end end
    return out
end
Tools["raycast-camera"] = function(a)
    local camera = Workspace.CurrentCamera
    assert(camera, "No camera available")
    local result = Workspace:Raycast(camera.CFrame.Position, camera.CFrame.LookVector * limit(a.distance, 1000, 100000))
    if not result then return {hit = false} end
    return {hit = true, instance = serialize(result.Instance), position = serialize(result.Position), normal = serialize(result.Normal), distance = result.Distance, material = tostring(result.Material)}
end
Tools["list-sounds"] = function(a)
    local out = {}
    for _, scope in ipairs({Workspace, game:GetService("SoundService")}) do
        for _, obj in ipairs(scope:GetDescendants()) do if obj:IsA("Sound") and obj.IsPlaying then
            out[#out + 1] = {path = obj:GetFullName(), soundId = obj.SoundId, volume = obj.Volume, loudness = obj.PlaybackLoudness, position = obj.TimePosition}
            if #out >= limit(a.limit, 20) then return out end
        end end
    end
    return out
end
Tools["list-animations"] = function()
    local c = LocalPlayer.Character
    local hum = c and c:FindFirstChildOfClass("Humanoid")
    assert(hum, "No character available")
    local out = {}
    for _, t in ipairs(hum:GetPlayingAnimationTracks()) do out[#out + 1] = {name = t.Name, id = t.Animation and t.Animation.AnimationId, speed = t.Speed, weight = t.WeightCurrent, priority = tostring(t.Priority)} end
    return out
end
Tools["find-instances"] = function(a)
    local scope = mustFind(a.scope or "ReplicatedStorage")
    local out = {}
    for _, obj in ipairs(scope:GetDescendants()) do
        if (not a.query or obj.Name:lower():find(tostring(a.query):lower(), 1, true)) and (not a.class or a.class == "" or obj:IsA(a.class)) then
            out[#out + 1] = serialize(obj)
            if #out >= limit(a.limit, 25) then break end
        end
    end
    return out
end
Tools["get-instance"] = function(a)
    local obj = mustFind(a.path)
    local out = {path = obj:GetFullName(), class = obj.ClassName, properties = {}, children = {}}
    local props = a.props and #a.props > 0 and a.props or {"Name", "ClassName", "Position", "Size", "CFrame", "Color", "Transparency", "Anchored", "CanCollide", "Value", "Text", "Visible", "Enabled"}
    for _, key in ipairs(props) do pcall(function() out.properties[key] = serialize(obj[key]) end) end
    for i, child in ipairs(obj:GetChildren()) do if i > 100 then break end out.children[#out.children + 1] = serialize(child) end
    return out
end
Tools["get-children"] = function(a)
    local count = 0
    local function walk(obj, depth)
        local out = {}
        if depth > limit(a.depth, 1, 5) then return out end
        for _, child in ipairs(obj:GetChildren()) do
            if count >= limit(a.limit, 40, 150) then break end
            count = count + 1
            local row = serialize(child)
            row.children = walk(child, depth + 1)
            out[#out + 1] = row
        end
        return out
    end
    return walk(mustFind(a.path), 1)
end
Tools["set-properties"] = function(a)
    local obj = mustFind(a.path)
    local out = {}
    for key, value in pairs(a.props or {}) do local ok, err = pcall(function() obj[key] = coerce(value) end) out[key] = ok and true or tostring(err) end
    return out
end
Tools["list-remotes"] = function(a)
    local out = {}
    for _, obj in ipairs(mustFind(a.scope or "ReplicatedStorage"):GetDescendants()) do
        if obj:IsA("RemoteEvent") or obj:IsA("RemoteFunction") or obj:IsA("UnreliableRemoteEvent") then out[#out + 1] = serialize(obj) if #out >= limit(a.limit, 40) then break end end
    end
    return out
end
local function remoteArgs(a) local out = {} for i, v in ipairs(a.args or {}) do out[i] = coerce(v) end return out end
Tools["fire-remote"] = function(a) local obj = mustFind(a.remote) assert(obj:IsA("RemoteEvent") or obj:IsA("UnreliableRemoteEvent"), "Expected a RemoteEvent") obj:FireServer(table.unpack(remoteArgs(a))) return true end
Tools["invoke-remote"] = function(a) local obj = mustFind(a.remote) assert(obj:IsA("RemoteFunction"), "Expected a RemoteFunction") return obj:InvokeServer(table.unpack(remoteArgs(a))) end
local function source(obj)
    if type(decompile) == "function" then return decompile(obj) end
    local ok, text = pcall(function() return obj.Source end)
    assert(ok and type(text) == "string" and #text > 0, "This executor cannot read script sources")
    return text
end
Tools["decompile-script"] = function(a)
    local text = source(mustFind(a.path))
    local offset = math.max(0, tonumber(a.offset) or 0)
    return {source = text:sub(offset + 1, offset + limit(a.length, 1600, 12000)), totalLength = #text, offset = offset}
end
Tools["script-grep"] = function(a)
    local out = {}
    local scanned = 0
    for _, obj in ipairs(mustFind(a.scope or "ReplicatedStorage"):GetDescendants()) do
        if obj:IsA("LuaSourceContainer") then
            scanned = scanned + 1
            local ok, text = pcall(source, obj)
            if ok then local line = 0 for value in (text .. "\n"):gmatch("([^\n]*)\n") do
                line = line + 1
                if value:find(tostring(a.pattern), 1, true) then out[#out + 1] = {path = obj:GetFullName(), line = line, text = value:sub(1, 1000)} end
                if #out >= limit(a.limit, 10, 50) then return out end
            end end
            if scanned >= limit(a.maxScripts, 60, 150) then break end
        end
    end
    return out
end
Tools["teleport"] = function(a)
    local c = LocalPlayer.Character
    assert(c, "No character available")
    local target
    if a.player and a.player ~= "" then local p = player(a.player) target = p.Character and p.Character:GetPivot() end
    if not target and type(a.position) == "table" and #a.position == 3 then target = CFrame.new(tonumber(a.position[1]), tonumber(a.position[2]), tonumber(a.position[3])) end
    assert(target, "Provide a player or [x, y, z] position")
    c:PivotTo(target)
    return serialize(c:GetPivot())
end
Tools["send-chat"] = function(a)
    local service = game:GetService("TextChatService")
    if service.ChatVersion == Enum.ChatVersion.TextChatService then local channels = service:FindFirstChild("TextChannels") local channel = channels and channels:FindFirstChild("RBXGeneral") assert(channel, "No chat channel available") channel:SendAsync(a.message)
    else game:GetService("ReplicatedStorage"):WaitForChild("DefaultChatSystemChatEvents"):WaitForChild("SayMessageRequest"):FireServer(a.message, "All") end
    return true
end
Tools["set-character"] = function(a)
    local c = LocalPlayer.Character
    local hum = c and c:FindFirstChildOfClass("Humanoid")
    assert(hum, "No character available")
    if a.walkSpeed ~= nil then hum.WalkSpeed = a.walkSpeed end
    if a.jumpPower ~= nil then hum.UseJumpPower = true hum.JumpPower = a.jumpPower end
    if a.health ~= nil then hum.Health = a.health end
    if a.god then hum.MaxHealth = 1e9 hum.Health = 1e9 end
    return {walkSpeed = hum.WalkSpeed, jumpPower = hum.JumpPower, health = hum.Health}
end
local idleConnection
Tools["anti-afk"] = function(a)
    if idleConnection then idleConnection:Disconnect() idleConnection = nil end
    if a.enabled then idleConnection = track(LocalPlayer.Idled:Connect(function() local input = game:GetService("VirtualUser") input:CaptureController() input:ClickButton2(Vector2.new()) end)) end
    return {enabled = a.enabled}
end
Tools["interact"] = function(a)
    local obj = a.path and a.path ~= "" and mustFind(a.path) or nil
    if not obj then
        local root = LocalPlayer.Character and LocalPlayer.Character:FindFirstChild("HumanoidRootPart")
        assert(root, "No character available")
        local best = tonumber(a.radius) or 20
        for _, item in ipairs(Workspace:GetDescendants()) do
            if item:IsA(a.nearest == "click" and "ClickDetector" or "ProximityPrompt") then
                local parent = item.Parent
                local pos = parent and (parent:IsA("BasePart") and parent.Position or parent:IsA("Attachment") and parent.WorldPosition)
                if pos and (pos - root.Position).Magnitude < best then best = (pos - root.Position).Magnitude obj = item end
            end
        end
    end
    assert(obj, "No interaction found")
    if obj:IsA("ProximityPrompt") then assert(type(fireproximityprompt) == "function", "Executor does not support prompts") fireproximityprompt(obj)
    elseif obj:IsA("ClickDetector") then assert(type(fireclickdetector) == "function", "Executor does not support click detectors") fireclickdetector(obj)
    else error("Expected a ProximityPrompt or ClickDetector") end
    return serialize(obj)
end
Tools["rejoin"] = function() local ts = game:GetService("TeleportService") if game.JobId ~= "" then ts:TeleportToPlaceInstance(game.PlaceId, game.JobId, LocalPlayer) else ts:Teleport(game.PlaceId, LocalPlayer) end return true end
Tools["leave"] = function() task.delay(.5, function() LocalPlayer:Kick("Disconnected by Uplink") end) return true end
track(RunService.Heartbeat:Connect(function(dt) frameTime = frameTime * .9 + dt * .1 end))
track(game:GetService("LogService").MessageOut:Connect(function(message, messageType)
    logs[#logs + 1] = {message = tostring(message):sub(1, 2000), type = tostring(messageType), t = DateTime.now().UnixTimestampMillis}
    if #logs > 150 then table.remove(logs, 1) end
end))
local hookActive = true
local originalNamecall
if type(hookmetamethod) == "function" and type(getnamecallmethod) == "function" and type(newcclosure) == "function" then
    local ok, original = pcall(function()
        local old
        old = hookmetamethod(game, "__namecall", newcclosure(function(self, ...)
            local method = getnamecallmethod()
            if running and hookActive and typeof(self) == "Instance" and (method == "FireServer" or method == "InvokeServer") then
                local args = {...}
                pcall(function() enqueue("remote", {remote = self:GetFullName(), method = method, args = args}) end)
            end
            return old(self, ...)
        end))
        return old
    end)
    if ok then originalNamecall = original end
end
local function state()
    local info = playerInfo(LocalPlayer)
    return {health = info.health, position = info.position, team = info.team, tools = info.tools, players = #Players:GetPlayers(), fps = math.floor(1 / math.max(frameTime, .001))}
end
local function hello()
    local publicName = game.Name
    pcall(function() publicName = game:GetService("MarketplaceService"):GetProductInfo(game.PlaceId).Name end)
    return http("POST", "/api/link/hello", {sid = sid, placeId = game.PlaceId, placeName = game.Name, publicName = publicName, universeId = game.GameId, jobId = game.JobId, player = LocalPlayer.Name, userId = LocalPlayer.UserId, displayName = LocalPlayer.DisplayName, executor = identifyexecutor and identifyexecutor() or "unknown", transport = "request", version = "2.0"})
end
local function execute(id, code)
    if active >= 2 then http("POST", "/api/link/result", {sid = sid, id = id, ok = false, error = "Two commands are already running"}) return end
    active = active + 1
    task.spawn(function()
        local chunk, err = loadstring(code, "Uplink_" .. id)
        local ok, value
        if chunk then ok, value = pcall(chunk) else ok, value = false, err end
        local payload = {sid = sid, id = id, ok = ok, value = ok and serialize(value) or nil, error = not ok and tostring(value):sub(1, 2000) or nil}
        local encodedOk, encoded = pcall(HttpService.JSONEncode, HttpService, payload)
        if not encodedOk then payload = {sid = sid, id = id, ok = false, error = "The result could not be JSON encoded"}
        elseif #encoded > 240000 then payload.value = {truncated = true, preview = encoded:sub(1, 120000)} end
        for attempt = 1, 3 do local posted = http("POST", "/api/link/result", payload) if posted then break end task.wait(attempt) end
        active = active - 1
    end)
end
Global.__GameLinkCleanup = function()
    if not running then return end
    running = false
    hookActive = false
    for _, c in ipairs(connections) do pcall(function() c:Disconnect() end) end
    table.clear(connections)
    Global.__UplinkTools = nil
    task.spawn(function() http("POST", "/api/link/disconnect", {sid = sid}) end)
end
track(LocalPlayer.OnTeleport:Connect(function(teleportState)
    if teleportState ~= Enum.TeleportState.Started then return end
    local queue = queue_on_teleport or queueonteleport or (syn and syn.queue_on_teleport)
    if type(queue) == "function" then
        local code = 'getgenv().GameLinkBase=' .. string.format("%q", BASE) .. '\ngetgenv().GameLinkToken=' .. string.format("%q", TOKEN) .. '\nlocal r=request or http_request or (syn and syn.request) local v=r({Url=getgenv().GameLinkBase.."/client.lua",Method="GET"}) if v.StatusCode==200 then loadstring(v.Body)() end'
        pcall(queue, code)
    end
end))
task.spawn(function()
    local failures = 0
    while running do
        if not linked then
            local ok, _, status = hello()
            linked = ok
            if status == 403 then Global.__GameLinkCleanup() break end
        end
        if linked then
            local batch = events
            events = {}
            if dropped > 0 then batch[#batch + 1] = {kind = "log", data = {msg = tostring(dropped) .. " events dropped"}} dropped = 0 end
            local ok, _, statusCode = http("POST", "/api/link/event", {sid = sid, state = state(), events = batch})
            if not ok then
                for i = math.max(1, #batch - 99), #batch do if #events < 100 then events[#events + 1] = batch[i] end end
                if statusCode == 409 then linked = false end
            end
            local cmdOk, response, cmdStatus = http("GET", "/api/link/cmd?sid=" .. HttpService:UrlEncode(sid) .. "&_=" .. tostring(DateTime.now().UnixTimestampMillis))
            if cmdStatus == 403 then Global.__GameLinkCleanup() break end
            if cmdStatus == 409 then linked = false end
            if cmdOk then local id, code = response:match("^(%d+)\n(.*)$") if id and tonumber(id) > 0 and #code > 0 then execute(tonumber(id), code) end end
            failures = ok and cmdOk and 0 or failures + 1
        else failures = failures + 1 end
        task.wait(failures > 3 and math.min(15, failures) or 1)
    end
end)
return {version = "2.0", sid = sid, disconnect = Global.__GameLinkCleanup}

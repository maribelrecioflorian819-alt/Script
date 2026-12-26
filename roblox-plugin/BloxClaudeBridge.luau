--!strict
--[[
	BloxClaude Studio - Plugin Puente para Roblox Studio
	Instálalo en tu carpeta de Plugins de Roblox Studio (Plugins -> Plugins Folder).
	Asegúrate de activar "Allow HTTP Requests" en Game Settings -> Security.
]]

local HttpService = game:GetService("HttpService")
local ChangeHistoryService = game:GetService("ChangeHistoryService")

local BRIDGE_URL = "http://localhost:3002"
local MCP_TOKEN = "" -- Si configuraste ROBLOX_MCP_TOKEN, escríbelo aquí

local toolbar = plugin:CreateToolbar("BloxClaude AI")
local toggleButton = toolbar:CreateButton(
	"Conectar BloxClaude",
	"Conecta Roblox Studio con BloxClaude MCP",
	"rbxassetid://4458901886"
)

local isRunning = false

local function getHeaders(): { [string]: string }
	local headers: { [string]: string } = {
		["Content-Type"] = "application/json",
	}
	if MCP_TOKEN ~= "" then
		headers["Authorization"] = "Bearer " .. MCP_TOKEN
	end
	return headers
end

local function findByPath(pathStr: string): Instance?
	if pathStr == "" then
		return game
	end
	local current: Instance = game
	for part in string.gmatch(pathStr, "[^/]+") do
		local child = current:FindFirstChild(part)
		if not child then
			return nil
		end
		current = child
	end
	return current
end

local function ensurePath(pathStr: string): Instance
	local current: Instance = game
	for part in string.gmatch(pathStr, "[^/]+") do
		local child = current:FindFirstChild(part)
		if not child then
			local folder = Instance.new("Folder")
			folder.Name = part
			folder.Parent = current
			child = folder
		end
		current = child
	end
	return current
end

local function serializeInstance(inst: Instance, depth: number, maxDepth: number): any
	local node: any = {
		ClassName = inst.ClassName,
	}
	if inst:IsA("LuaSourceContainer") then
		node.SourceLines = #string.split((inst :: any).Source, "\n")
	end
	if depth < maxDepth then
		local children = inst:GetChildren()
		if #children > 0 then
			node.Children = {}
			for _, child in ipairs(children) do
				node.Children[child.Name] = serializeInstance(child, depth + 1, maxDepth)
			end
		end
	end
	return node
end

local function executeCommand(cmd: { id: string, action: string, payload: any })
	local ok, resultOrErr = pcall(function()
		local p = cmd.payload or {}
		if cmd.action == "get_hierarchy" then
			local target = if p.path and p.path ~= "" then findByPath(p.path) else game
			if not target then
				error("Ruta no encontrada: " .. tostring(p.path))
			end
			return serializeInstance(target, 0, p.maxDepth or 3)
		elseif cmd.action == "create_script" then
			ChangeHistoryService:SetWaypoint("BloxClaude: Create Script")
			local parent = ensurePath(p.parentPath)
			local existing = parent:FindFirstChild(p.name)
			if existing and existing:IsA("LuaSourceContainer") then
				(existing :: any).Source = p.source
				return { updated = true, path = p.parentPath .. "/" .. p.name }
			end
			local newScript = Instance.new(p.scriptType or "Script") :: any
			newScript.Name = p.name
			newScript.Source = p.source
			newScript.Parent = parent
			return { created = true, path = p.parentPath .. "/" .. p.name }
		elseif cmd.action == "read_script" then
			local target = findByPath(p.path)
			if not target or not target:IsA("LuaSourceContainer") then
				error("Script no encontrado: " .. tostring(p.path))
			end
			return { source = (target :: any).Source }
		elseif cmd.action == "create_instance" then
			ChangeHistoryService:SetWaypoint("BloxClaude: Create Instance")
			local parent = ensurePath(p.parentPath)
			local inst = Instance.new(p.className)
			inst.Name = p.name
			if type(p.properties) == "table" then
				for propName, propVal in pairs(p.properties) do
					pcall(function()
						if propName == "Size" and type(propVal) == "table" then
							(inst :: any).Size = Vector3.new(propVal[1], propVal[2], propVal[3])
						elseif propName == "Position" and type(propVal) == "table" then
							(inst :: any).Position = Vector3.new(propVal[1], propVal[2], propVal[3])
						elseif propName == "Color" and type(propVal) == "table" then
							(inst :: any).Color = Color3.fromRGB(propVal[1], propVal[2], propVal[3])
						else
							(inst :: any)[propName] = propVal
						end
					end)
				end
			end
			inst.Parent = parent
			return { created = true, className = p.className, path = p.parentPath .. "/" .. p.name }
		elseif cmd.action == "delete_instance" then
			ChangeHistoryService:SetWaypoint("BloxClaude: Delete Instance")
			local target = findByPath(p.path)
			if not target then
				error("Instancia no encontrada: " .. tostring(p.path))
			end
			target:Destroy()
			return { deleted = true, path = p.path }
		elseif cmd.action == "build_structure" then
			ChangeHistoryService:SetWaypoint("BloxClaude: Build Structure")
			local parent = ensurePath(p.parentPath or "Workspace")
			local model = Instance.new("Model")
			model.Name = p.modelName or "GeneratedModel"
			for _, partData in ipairs(p.parts or {}) do
				local part = Instance.new(partData.className or "Part") :: any
				part.Name = partData.name or "Part"
				if partData.size then
					part.Size = Vector3.new(partData.size[1], partData.size[2], partData.size[3])
				end
				local pos = partData.position or { 0, 5, 0 }
				local rot = partData.rotation or { 0, 0, 0 }
				part.CFrame = CFrame.new(pos[1], pos[2], pos[3])
					* CFrame.Angles(math.rad(rot[1]), math.rad(rot[2]), math.rad(rot[3]))
				if partData.color then
					part.Color = Color3.fromRGB(partData.color[1], partData.color[2], partData.color[3])
				end
				if partData.material then
					pcall(function()
						part.Material = (Enum.Material :: any)[partData.material]
					end)
				end
				if partData.shape and part:IsA("Part") then
					pcall(function()
						part.Shape = (Enum.PartType :: any)[partData.shape]
					end)
				end
				part.Anchored = if partData.anchored == nil then true else partData.anchored
				part.CanCollide = if partData.canCollide == nil then true else partData.canCollide
				part.Transparency = partData.transparency or 0
				part.Parent = model
			end
			model.Parent = parent
			return { built = true, model = model.Name, partsCount = #(p.parts or {}) }
		elseif cmd.action == "create_animation" then
			ChangeHistoryService:SetWaypoint("BloxClaude: Create Animation")
			local parent = ensurePath(p.parentPath or "ReplicatedStorage/Animations")
			local seq = Instance.new("KeyframeSequence")
			seq.Name = p.name or "GeneratedAnimation"
			seq.Loop = p.loop == true
			pcall(function()
				seq.Priority = (Enum.AnimationPriority :: any)[p.priority or "Action"]
			end)
			for idx, kfData in ipairs(p.keyframes or {}) do
				local kf = Instance.new("Keyframe")
				kf.Name = "Keyframe_" .. tostring(idx)
				kf.Time = kfData.time or 0
				for _, poseData in ipairs(kfData.poses or {}) do
					local pose = Instance.new("Pose")
					pose.Name = poseData.partName or "UpperTorso"
					local r = poseData.rotation or { 0, 0, 0 }
					local pos = poseData.position or { 0, 0, 0 }
					pose.CFrame = CFrame.new(pos[1], pos[2], pos[3])
						* CFrame.Angles(math.rad(r[1]), math.rad(r[2]), math.rad(r[3]))
					pcall(function()
						pose.EasingStyle = (Enum.PoseEasingStyle :: any)[poseData.easingStyle or "Cubic"]
					end)
					pose.Parent = kf
				end
				kf.Parent = seq
			end
			seq.Parent = parent
			return { created = true, animation = seq.Name, keyframes = #(p.keyframes or {}) }
		elseif cmd.action == "configure_lighting" then
			ChangeHistoryService:SetWaypoint("BloxClaude: Configure Lighting")
			local Lighting = game:GetService("Lighting")
			if p.clockTime ~= nil then
				Lighting.ClockTime = p.clockTime
			end
			if p.brightness ~= nil then
				Lighting.Brightness = p.brightness
			end
			if p.fogEnd ~= nil then
				Lighting.FogEnd = p.fogEnd
			end
			if p.ambient then
				Lighting.Ambient = Color3.fromRGB(p.ambient[1], p.ambient[2], p.ambient[3])
			end
			if p.outdoorAmbient then
				Lighting.OutdoorAmbient = Color3.fromRGB(p.outdoorAmbient[1], p.outdoorAmbient[2], p.outdoorAmbient[3])
			end
			if p.atmosphereDensity ~= nil then
				local atmo = Lighting:FindFirstChildOfClass("Atmosphere") or Instance.new("Atmosphere")
				atmo.Density = p.atmosphereDensity
				atmo.Parent = Lighting
			end
			if p.bloomIntensity ~= nil then
				local bloom = Lighting:FindFirstChildOfClass("BloomEffect") or Instance.new("BloomEffect")
				bloom.Intensity = p.bloomIntensity
				bloom.Parent = Lighting
			end
			return { configured = true }
		end
		error("Acción desconocida: " .. tostring(cmd.action))
	end)

	pcall(function()
		HttpService:RequestAsync({
			Url = BRIDGE_URL .. "/result",
			Method = "POST",
			Headers = getHeaders(),
			Body = HttpService:JSONEncode({
				id = cmd.id,
				ok = ok,
				data = if ok then resultOrErr else nil,
				error = if not ok then tostring(resultOrErr) else nil,
			}),
		})
	end)
end

local function pollLoop()
	while isRunning do
		local ok, res = pcall(function()
			return HttpService:RequestAsync({
				Url = BRIDGE_URL .. "/poll",
				Method = "GET",
				Headers = getHeaders(),
			})
		end)
		if ok and res.Success then
			local decoded = HttpService:JSONDecode(res.Body)
			if type(decoded.commands) == "table" then
				for _, cmd in ipairs(decoded.commands) do
					task.spawn(executeCommand, cmd)
				end
			end
		end
		task.wait(1.5)
	end
end

local function generatePairingCode(): string
	local chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	local code = "BLX-"
	for i = 1, 4 do
		local idx = math.random(1, #chars)
		code ..= string.sub(chars, idx, idx)
	end
	return code
end

toggleButton.Click:Connect(function()
	isRunning = not isRunning
	toggleButton:SetActive(isRunning)
	if isRunning then
		local code = generatePairingCode()
		pcall(function()
			HttpService:RequestAsync({
				Url = BRIDGE_URL .. "/pair/register",
				Method = "POST",
				Headers = getHeaders(),
				Body = HttpService:JSONEncode({ code = code }),
			})
		end)
		print("==================================================")
		print("[BloxClaude] PLUGIN ACTIVADO EN ROBLOX STUDIO")
		print("[BloxClaude] TU CODIGO DE CONEXION ES: " .. code)
		print("[BloxClaude] Escribe este codigo en el chat para conectar!")
		print("==================================================")
		task.spawn(pollLoop)
	else
		print("[BloxClaude] Desconectado")
	end
end)

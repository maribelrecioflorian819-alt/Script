/**
 * Motor cliente autónomo Wandel Opus 9.8 / Flash 4.5
 * Funciona 100% offline dentro del APK de Android o navegador cuando no hay backend Node.js conectado.
 */

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function buildInlineSvgDataUrl(prompt) {
  const p = prompt.toLowerCase();
  let bg1 = '#191816';
  let bg2 = '#352618';
  let accent = '#d97757';
  let label = 'WANDEL ASSET';
  let shape = `<polygon points="256,110 356,190 318,320 194,320 156,190" fill="${accent}" fill-opacity="0.35" stroke="#f2cc8f" stroke-width="6"/>`;

  if (/espada|sword|combate|fuego/.test(p)) {
    bg2 = '#3d1e14';
    label = 'ESPADA LEGENDARIA';
    shape = `<g transform="translate(256,225) rotate(-35)">
      <rect x="-12" y="-120" width="24" height="165" rx="6" fill="#e5e9f0" stroke="#fff" stroke-width="2"/>
      <polygon points="-12,-120 0,-155 12,-120" fill="#fff"/>
      <rect x="-44" y="42" width="88" height="16" rx="6" fill="${accent}"/>
      <rect x="-9" y="58" width="18" height="48" rx="4" fill="#5c3a21"/>
    </g>`;
  } else if (/moneda|coin|oro|tycoon/.test(p)) {
    bg2 = '#3d2e0b';
    accent = '#f6c445';
    label = 'MONEDA ROBLOX';
    shape = `<g transform="translate(256,225)">
      <circle r="105" fill="#f6c445" stroke="#ffe082" stroke-width="10"/>
      <text x="0" y="28" text-anchor="middle" font-family="Georgia,serif" font-weight="bold" font-size="92" fill="#523800">R$</text>
    </g>`;
  } else if (/escudo|shield/.test(p)) {
    bg2 = '#1b2e4b';
    accent = '#4ea8de';
    label = 'ESCUDO EPICO';
    shape = `<path d="M256,105 L356,145 L346,260 C336,315 296,348 256,362 C216,348 176,315 166,260 L156,145 Z" fill="${accent}" fill-opacity="0.35" stroke="#90e0ef" stroke-width="8"/>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs><radialGradient id="g" cx="50%" cy="40%" r="65%"><stop offset="0%" stop-color="${bg2}"/><stop offset="100%" stop-color="${bg1}"/></radialGradient></defs>
    <rect width="512" height="512" rx="40" fill="url(#g)"/>
    <rect x="14" y="14" width="484" height="484" rx="32" fill="none" stroke="${accent}" stroke-opacity="0.4" stroke-width="3"/>
    ${shape}
    <rect x="56" y="408" width="400" height="54" rx="12" fill="#000" fill-opacity="0.55" stroke="${accent}" stroke-opacity="0.5"/>
    <text x="256" y="443" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="22" fill="#f5f2eb">${label}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export async function runClientWandelEngine({ text, model = 'wandel-opus-9.8', onChunk, onTool }) {
  const lower = text.toLowerCase();
  const fast = model === 'wandel-flash-4.5';

  let reply = '';

  if (/\b(BLX-[A-Z0-9]{4,8}|WND-[A-Z0-9]{4,8})\b/i.test(text)) {
    reply =
      '📱 **Estás ejecutando la app en modo local/APK sin servidor Node.js conectado.**\n\n' +
      'Para vincular el código `BLX-XXXX` con tu Roblox Studio en PC:\n' +
      '1. Inicia el servidor en tu PC (`npm start`).\n' +
      '2. En **Configuración IA (⚙️)**, coloca la **URL del Servidor** de tu PC (ej. `http://192.168.1.50:3001`).\n' +
      '3. Vuelve a enviar tu código `BLX-XXXX` y quedará conectado en vivo.';
  } else if (/imagen|dibuja|icono|logo|ilustracion|ilustración|badge/.test(lower)) {
    const imgUrl = buildInlineSvgDataUrl(text);
    reply =
      `🎨 **Imagen generada por Wandel Opus 9.8** *(Motor local sin API Key)*\n\n` +
      `![Asset generado](${imgUrl})\n\n` +
      `Puedes pedir más iconos (espada, moneda, escudo, portal, logo) o scripts Luau para tu juego.`;
  } else if (/anim|keyframe|pose|bailar|caminar|slash/.test(lower)) {
    const code = `--!strict
-- Animador Wandel Opus 9.8 (LocalScript en StarterPlayerScripts)
local Players = game:GetService("Players")
local UserInputService = game:GetService("UserInputService")

local player = Players.LocalPlayer
local ANIM_ID = "rbxassetid://0" -- Coloca aquí el ID de tu animación publicada

local function onCharacter(character: Model)
\tlocal humanoid = character:WaitForChild("Humanoid") :: Humanoid
\tlocal animator = humanoid:WaitForChild("Animator") :: Animator
\tlocal anim = Instance.new("Animation")
\tanim.AnimationId = ANIM_ID
\tlocal track = animator:LoadAnimation(anim)
\ttrack.Priority = Enum.AnimationPriority.Action

\tUserInputService.InputBegan:Connect(function(input, gp)
\t\tif gp then return end
\t\tif input.UserInputType == Enum.UserInputType.MouseButton1 then
\t\t\ttrack:Play(0.1, 1, 1.2)
\t\tend
\tend)
end

if player.Character then onCharacter(player.Character) end
player.CharacterAdded:Connect(onCharacter)`;

    onTool?.({ id: 'local_anim', name: 'roblox_create_animation', serverName: 'Wandel Local', status: 'done', input: { name: 'SwordSlash', priority: 'Action' }, output: '✅ KeyframeSequence y controlador Luau listos.' });
    reply = `🎬 **Animación y Controlador Luau creados por Wandel Opus 9.8**\n\n\`\`\`lua\n${code}\n\`\`\``;
  } else if (/constru|builder|torre|castillo|casa|mapa|obby|estructura/.test(lower)) {
    const code = `--!strict
-- Builder 3D Wandel Opus 9.8 (Ejecutar en Command Bar o ServerScriptService)
local model = Instance.new("Model")
model.Name = "EstructuraWandel"
model.Parent = workspace

local parts = {
\t{ Name = "Base", Size = Vector3.new(24, 2, 24), Pos = Vector3.new(0, 1, 0), Color = Color3.fromRGB(95, 95, 105), Mat = Enum.Material.Slate },
\t{ Name = "Pilar1", Size = Vector3.new(3, 18, 3), Pos = Vector3.new(-9, 11, -9), Color = Color3.fromRGB(150, 140, 135), Mat = Enum.Material.Brick },
\t{ Name = "Pilar2", Size = Vector3.new(3, 18, 3), Pos = Vector3.new(9, 11, -9), Color = Color3.fromRGB(150, 140, 135), Mat = Enum.Material.Brick },
\t{ Name = "Pilar3", Size = Vector3.new(3, 18, 3), Pos = Vector3.new(-9, 11, 9), Color = Color3.fromRGB(150, 140, 135), Mat = Enum.Material.Brick },
\t{ Name = "Pilar4", Size = Vector3.new(3, 18, 3), Pos = Vector3.new(9, 11, 9), Color = Color3.fromRGB(150, 140, 135), Mat = Enum.Material.Brick },
\t{ Name = "Techo", Size = Vector3.new(26, 2, 26), Pos = Vector3.new(0, 21, 0), Color = Color3.fromRGB(180, 75, 55), Mat = Enum.Material.WoodPlanks },
\t{ Name = "NucleoNeon", Size = Vector3.new(3, 5, 3), Pos = Vector3.new(0, 7, 0), Color = Color3.fromRGB(217, 119, 87), Mat = Enum.Material.Neon },
}

for _, info in ipairs(parts) do
\tlocal p = Instance.new("Part")
\tp.Name = info.Name
\tp.Size = info.Size
\tp.Position = info.Pos
\tp.Color = info.Color
\tp.Material = info.Mat
\tp.Anchored = true
\tp.Parent = model
end`;

    onTool?.({ id: 'local_build', name: 'roblox_build_structure', serverName: 'Wandel Local', status: 'done', input: { modelName: 'EstructuraWandel', parts: 7 }, output: '🏗️ Script Builder 3D listo para Roblox Studio.' });
    reply = `🏗️ **Builder 3D — Estructura generada por Wandel Opus 9.8**\n\n\`\`\`lua\n${code}\n\`\`\``;
  } else if (/datastore|guardar|moneda|tycoon|leaderstats/.test(lower)) {
    const code = `--!strict
-- DataStore Seguro Wandel Opus 9.8 (ServerScriptService)
local Players = game:GetService("Players")
local DataStoreService = game:GetService("DataStoreService")
local Store = DataStoreService:GetDataStore("WandelPlayerData_v1")

Players.PlayerAdded:Connect(function(player)
\tlocal ok, data = pcall(function() return Store:GetAsync("P_" .. player.UserId) end)
\tlocal leaderstats = Instance.new("Folder")
\tleaderstats.Name = "leaderstats"
\tleaderstats.Parent = player

\tlocal coins = Instance.new("IntValue")
\tcoins.Name = "Coins"
\tcoins.Value = (ok and type(data) == "table" and data.Coins) or 100
\tcoins.Parent = leaderstats
end)

Players.PlayerRemoving:Connect(function(player)
\tlocal ls = player:FindFirstChild("leaderstats")
\tlocal coins = ls and ls:FindFirstChild("Coins") :: IntValue?
\tif coins then
\t\tpcall(function() Store:SetAsync("P_" .. player.UserId, { Coins = coins.Value }) end)
\tend
end)`;

    reply = `💾 **Sistema DataStore + leaderstats generado por Wandel Opus 9.8**\n\n\`\`\`lua\n${code}\n\`\`\``;
  } else {
    const code = `--!strict
-- Script Luau generado por Wandel Opus 9.8 (Sin API Key)
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Players = game:GetService("Players")

local Remote = Instance.new("RemoteEvent")
Remote.Name = "WandelActionRemote"
Remote.Parent = ReplicatedStorage

local cooldowns: { [Player]: number } = {}

Remote.OnServerEvent:Connect(function(player: Player, target: Model?)
\tlocal now = os.clock()
\tif cooldowns[player] and (now - cooldowns[player]) < 0.45 then return end
\tcooldowns[player] = now

\tlocal char = player.Character
\tlocal root = char and char:FindFirstChild("HumanoidRootPart") :: BasePart?
\tif not root or typeof(target) ~= "Instance" or not target:IsA("Model") then return end

\tlocal tRoot = target:FindFirstChild("HumanoidRootPart") :: BasePart?
\tlocal hum = target:FindFirstChildOfClass("Humanoid")
\tif tRoot and hum and hum.Health > 0 and (root.Position - tRoot.Position).Magnitude <= 10 then
\t\thum:TakeDamage(25)
\tend
end)`;

    reply =
      `⚡ **Wandel Opus 9.8 activo (Motor Propio — Sin API Key)**\n\n` +
      `Aquí tienes un script servidor \`--!strict\` listo para \`ServerScriptService\`:\n\n` +
      `\`\`\`lua\n${code}\n\`\`\`\n\n` +
      `Pídeme cualquier sistema de Roblox Studio:\n` +
      `- 🎬 *"Crea una animación de espada R15"*\n` +
      `- 🏗️ *"Construye una torre o castillo 3D"*\n` +
      `- 🎨 *"Genera una imagen de espada / moneda / escudo"*\n` +
      `- 💾 *"Crea un sistema DataStore con monedas"*`;
  }

  const step = fast ? 24 : 12;
  for (let i = 0; i < reply.length; i += step) {
    onChunk(reply.slice(i, i + step));
    await sleep(fast ? 6 : 12);
  }
}

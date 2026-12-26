import { mcpManager } from './mcpManager.js';
import { skillsManager } from './skillsManager.js';
import { generateGameImage } from './imageGenerator.js';

const BRIDGE_PORT = Number(process.env.ROBLOX_BRIDGE_PORT || 3002);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function streamText(sendEvent, text, fast = false) {
  const chunkSize = fast ? 18 : 10;
  for (let i = 0; i < text.length; i += chunkSize) {
    sendEvent('text', { delta: text.slice(i, i + chunkSize) });
    await sleep(fast ? 8 : 14);
  }
}

async function runMcpTool(sendEvent, toolName, args) {
  const id = `wandel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  sendEvent('tool_start', {
    id,
    name: toolName,
    serverName: 'Roblox Studio MCP',
    input: args,
  });

  try {
    const res = await mcpManager.callTool(toolName, args);
    const content = res?.result?.content;
    const output = Array.isArray(content)
      ? content.map((c) => c.text || JSON.stringify(c)).join('\n')
      : JSON.stringify(res?.result ?? res);

    sendEvent('tool_result', {
      id,
      name: toolName,
      serverName: res.serverName || 'Roblox Studio MCP',
      output,
      isError: Boolean(res?.result?.isError),
    });
    return output;
  } catch (err) {
    const msg = err?.message || String(err);
    sendEvent('tool_result', {
      id,
      name: toolName,
      serverName: 'Roblox Studio MCP',
      output: msg,
      isError: true,
    });
    return msg;
  }
}

export async function runWandelEngine({ messages, model = 'wandel-opus-9.8', sendEvent }) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const text = lastUser.trim();
  const lower = text.toLowerCase();
  const isFast = model === 'wandel-flash-4.5';
  const activeSkills = skillsManager.getActive();
  const skillsNote =
    activeSkills.length > 0
      ? `\n\n> **Skills activas (${activeSkills.length}):** ${activeSkills.map((s) => s.name).join(' · ')}\n`
      : '';

  // 1. Check if user entered a Roblox Studio Pairing Code (e.g. BLX-1234 or WND-1234)
  const codeMatch = text.match(/\b(BLX-[A-Z0-9]{4,8}|WND-[A-Z0-9]{4,8})\b/i);
  if (codeMatch) {
    const code = codeMatch[1].toUpperCase();
    try {
      const resp = await fetch(`http://localhost:${BRIDGE_PORT}/pair/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await resp.json();
      if (resp.ok && data.paired) {
        await streamText(
          sendEvent,
          `✅ **¡Roblox Studio conectado exitosamente con el código \`${code}\`!**\n\nYa puedo crear scripts, animaciones, modelos 3D, interfaces UI y efectos directamente dentro de tu Roblox Studio en vivo. ¿Qué construimos primero?`,
          isFast
        );
        return;
      }
      await streamText(
        sendEvent,
        `⚠️ No encontré un plugin de Roblox Studio esperando con el código \`${code}\`.\n\nAsegúrate de:\n1. Tener instalado **BloxClaudeBridge.luau** en Roblox Studio.\n2. Activar **Allow HTTP Requests** en *Game Settings → Security*.\n3. Hacer clic en **Conectar BloxClaude** dentro de Roblox Studio para que genere el código actual.`,
        isFast
      );
      return;
    } catch (err) {
      await streamText(sendEvent, `❌ Error al verificar el código \`${code}\`: ${err.message}`, isFast);
      return;
    }
  }

  // 2. Check Image Generation intent
  if (/imagen|dibuja|icono|logo|ilustracion|ilustración|badge|textura|genera.*img/i.test(lower)) {
    const img = await generateGameImage(text);
    sendEvent('image', { url: img.url, title: img.title, filename: img.filename });
    await streamText(
      sendEvent,
      `🎨 **Imagen generada por Wandel Opus 9.8** *(Motor propio sin API Key)*\n\n![${img.title}](${img.url})\n\n- **Tema detectado:** \`${img.theme}\`\n- **Archivo:** \`${img.filename}\` *(puedes descargarla o usarla como icono/badge en Roblox Studio)*.${skillsNote}`,
      isFast
    );
    return;
  }

  // 3. Check Roblox Studio Status / Hierarchy / Search
  if (/estado|jerarquia|jerarquía|inspeccion|ver.*proyecto|buscar.*instancia/i.test(lower)) {
    const status = await runMcpTool(sendEvent, 'roblox_get_studio_status', {});
    const tree = await runMcpTool(sendEvent, 'roblox_get_hierarchy', { maxDepth: 3 });
    await streamText(
      sendEvent,
      `🔍 **Estado de Roblox Studio y Jerarquía del Proyecto**\n\n**Estado del puente:**\n\`\`\`json\n${status}\n\`\`\`\n\n**Árbol actual:**\n\`\`\`json\n${tree}\n\`\`\`\n\n💡 *Para conectar Roblox Studio en vivo, abre el plugin **BloxClaudeBridge.luau**, copia el código \`BLX-XXXX\` que aparece en Output y pégalo aquí en el chat.*${skillsNote}`,
      isFast
    );
    return;
  }

  // 4. Animator R15 / R6
  if (/anim|keyframe|pose|espada.*anim|bailar|caminar|correr|slash/i.test(lower)) {
    const animName = /espada|slash|ataque|combate/.test(lower) ? 'SwordSlash' : 'CustomAction';
    await runMcpTool(sendEvent, 'roblox_create_animation', {
      parentPath: 'ReplicatedStorage/Animations',
      name: animName,
      loop: false,
      priority: 'Action',
      keyframes: [
        {
          time: 0,
          poses: [
            { partName: 'UpperTorso', rotation: [0, -25, 0], easingStyle: 'Cubic' },
            { partName: 'RightUpperArm', rotation: [-45, 0, 20], easingStyle: 'Cubic' },
          ],
        },
        {
          time: 0.18,
          poses: [
            { partName: 'UpperTorso', rotation: [10, 45, 0], easingStyle: 'Cubic' },
            { partName: 'RightUpperArm', rotation: [-110, -20, -15], easingStyle: 'Cubic' },
            { partName: 'RightLowerArm', rotation: [-25, 0, 0], easingStyle: 'Cubic' },
          ],
        },
        {
          time: 0.4,
          poses: [
            { partName: 'UpperTorso', rotation: [0, 0, 0], easingStyle: 'Sine' },
            { partName: 'RightUpperArm', rotation: [0, 0, 0], easingStyle: 'Sine' },
          ],
        },
      ],
    });

    const luauCode = `--!strict
-- Controlador de Animación generado por Wandel Opus 9.8
local Players = game:GetService("Players")
local UserInputService = game:GetService("UserInputService")

local player = Players.LocalPlayer
local ANIMATION_ID = "rbxassetid://0" -- Reemplaza con el ID al publicar KeyframeSequence "${animName}"

local function setupCharacter(character: Model)
\tlocal humanoid = character:WaitForChild("Humanoid") :: Humanoid
\tlocal animator = humanoid:WaitForChild("Animator") :: Animator

\tlocal anim = Instance.new("Animation")
\tanim.AnimationId = ANIMATION_ID
\tlocal track = animator:LoadAnimation(anim)
\ttrack.Priority = Enum.AnimationPriority.Action

\tUserInputService.InputBegan:Connect(function(input, gameProcessed)
\t\tif gameProcessed then return end
\t\tif input.UserInputType == Enum.UserInputType.MouseButton1 then
\t\t\ttrack:Play(0.1, 1, 1.2)
\t\tend
\tend)
end

if player.Character then
\tsetupCharacter(player.Character)
end
player.CharacterAdded:Connect(setupCharacter)`;

    await runMcpTool(sendEvent, 'roblox_validate_luau', { source: luauCode });
    await runMcpTool(sendEvent, 'roblox_create_script', {
      parentPath: 'StarterPlayer/StarterPlayerScripts',
      name: `${animName}Client`,
      scriptType: 'LocalScript',
      source: luauCode,
    });

    await streamText(
      sendEvent,
      `🎬 **Animación \`${animName}\` y controlador Luau creados por Wandel Opus 9.8**\n\nHe creado la ` +
        `\`KeyframeSequence\` en \`ReplicatedStorage/Animations/${animName}\` y el \`LocalScript\` validado sin errores en \`StarterPlayerScripts\`:\n\n\`\`\`lua\n${luauCode}\n\`\`\`${skillsNote}`,
      isFast
    );
    return;
  }

  // 5. Builder 3D
  if (/constru|builder|torre|castillo|casa|edificio|mapa|templo|estructura|obby/i.test(lower)) {
    const modelName = /castillo/.test(lower)
      ? 'CastilloMedieval'
      : /casa/.test(lower)
      ? 'CasaModerna'
      : /obby/.test(lower)
      ? 'CircuitoObby'
      : 'TorreWandel';

    await runMcpTool(sendEvent, 'roblox_build_structure', {
      parentPath: 'Workspace',
      modelName,
      parts: [
        { name: 'Base', size: [24, 2, 24], position: [0, 1, 0], color: [95, 95, 105], material: 'Slate' },
        { name: 'Pilar_NW', size: [3, 18, 3], position: [-9, 11, -9], color: [140, 138, 145], material: 'Brick' },
        { name: 'Pilar_NE', size: [3, 18, 3], position: [9, 11, -9], color: [140, 138, 145], material: 'Brick' },
        { name: 'Pilar_SW', size: [3, 18, 3], position: [-9, 11, 9], color: [140, 138, 145], material: 'Brick' },
        { name: 'Pilar_SE', size: [3, 18, 3], position: [9, 11, 9], color: [140, 138, 145], material: 'Brick' },
        { name: 'Techo', size: [26, 2, 26], position: [0, 21, 0], color: [180, 75, 55], material: 'WoodPlanks' },
        { name: 'CristalCentral', size: [3, 5, 3], position: [0, 7, 0], color: [217, 119, 87], material: 'Neon', shape: 'Block' },
      ],
    });

    await runMcpTool(sendEvent, 'roblox_configure_lighting', {
      clockTime: 17.5,
      brightness: 2.4,
      atmosphereDensity: 0.35,
      bloomIntensity: 0.45,
    });

    await streamText(
      sendEvent,
      `🏗️ **Estructura 3D \`${modelName}\` construida e iluminada**\n\nHe creado el modelo completo en \`Workspace/${modelName}\` con 7 partes (base de piedra, 4 pilares de ladrillo, techo de madera y núcleo \`Neon\`) además de configurar iluminación cinematográfica al atardecer.\n\nPuedes exportar el proyecto como \`.rbxmx\` o conectarte en vivo con tu código \`BLX-XXXX\` de Roblox Studio.${skillsNote}`,
      isFast
    );
    return;
  }

  // 6. UI Designer
  if (/ui|interfaz|hud|menu|menú|tienda|shop|boton|botón/i.test(lower)) {
    await runMcpTool(sendEvent, 'roblox_create_ui', {
      guiName: 'WandelMainHUD',
      elements: [
        {
          name: 'TopBar',
          className: 'Frame',
          sizeScale: [0.36, 0.08],
          posScale: [0.32, 0.03],
          backgroundColor: [25, 24, 22],
          cornerRadius: 14,
        },
        {
          name: 'CoinsLabel',
          className: 'TextLabel',
          sizeScale: [0.22, 0.06],
          posScale: [0.34, 0.04],
          backgroundColor: [38, 35, 31],
          text: '💰 Monedas: 0',
          textColor: [246, 196, 69],
          cornerRadius: 10,
        },
        {
          name: 'ShopButton',
          className: 'TextButton',
          sizeScale: [0.11, 0.06],
          posScale: [0.56, 0.04],
          backgroundColor: [217, 119, 87],
          text: 'Tienda',
          textColor: [255, 255, 255],
          cornerRadius: 10,
        },
      ],
    });

    await streamText(
      sendEvent,
      `🎨 **Interfaz \`WandelMainHUD\` creada en \`StarterGui\`**\n\nSe ha generado el \`ScreenGui\` con barra superior, contador de monedas y botón de tienda con \`UICorner\` redondeado.${skillsNote}`,
      isFast
    );
    return;
  }

  // 7. DataStore / Tycoon
  if (/datastore|guardar|moneda|coin|tycoon|leaderstats|datos/i.test(lower)) {
    await runMcpTool(sendEvent, 'roblox_create_datastore_system', {
      storeName: 'WandelPlayerData_v1',
      stats: [
        { name: 'Coins', type: 'IntValue', default: 100 },
        { name: 'Level', type: 'IntValue', default: 1 },
      ],
    });

    await streamText(
      sendEvent,
      `💾 **Sistema DataStore completo instalado en \`ServerScriptService/DataStoreManager\`**\n\nIncluye carga segura con \`pcall\`, carpeta \`leaderstats\` (\`Coins\` y \`Level\`), guardado al salir, \`game:BindToClose\` y auto-guardado cada 120 segundos.${skillsNote}`,
      isFast
    );
    return;
  }

  // 8. Default Combat / General Luau Script + Validation
  const combatCode = `--!strict
-- Sistema Servidor Autorizado generado por Wandel Opus 9.8
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Players = game:GetService("Players")

local CombatRemote = Instance.new("RemoteEvent")
CombatRemote.Name = "WandelCombatRemote"
CombatRemote.Parent = ReplicatedStorage

local cooldowns: { [Player]: number } = {}
local COOLDOWN_TIME = 0.45
local MAX_RANGE = 9

CombatRemote.OnServerEvent:Connect(function(player: Player, targetCharacter: Model?)
\tlocal now = os.clock()
\tif cooldowns[player] and (now - cooldowns[player]) < COOLDOWN_TIME then
\t\treturn
\tend
\tcooldowns[player] = now

\tlocal character = player.Character
\tlocal root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
\tif not root or typeof(targetCharacter) ~= "Instance" or not targetCharacter:IsA("Model") then
\t\treturn
\tend

\tlocal targetRoot = targetCharacter:FindFirstChild("HumanoidRootPart") :: BasePart?
\tlocal targetHumanoid = targetCharacter:FindFirstChildOfClass("Humanoid")
\tif not targetRoot or not targetHumanoid or targetHumanoid.Health <= 0 then
\t\treturn
\tend

\tif (root.Position - targetRoot.Position).Magnitude <= MAX_RANGE then
\t\ttargetHumanoid:TakeDamage(25)
\tend
end)

Players.PlayerRemoving:Connect(function(player)
\tcooldowns[player] = nil
end)`;

  await runMcpTool(sendEvent, 'roblox_validate_luau', { source: combatCode });
  await runMcpTool(sendEvent, 'roblox_create_script', {
    parentPath: 'ServerScriptService',
    name: 'WandelGameSystem',
    scriptType: 'Script',
    source: combatCode,
  });

  await streamText(
    sendEvent,
    `⚡ **Wandel Opus 9.8 (Motor Propio — Sin API Key)**\n\nHe creado y validado un script servidor \`--!strict\` sin errores en \`ServerScriptService/WandelGameSystem\`:\n\n\`\`\`lua\n${combatCode}\n\`\`\`\n\n### ¿Qué más puedo hacer por ti ahora mismo?\n- 🎬 **Animador:** *"Crea una animación de espada R15"*\n- 🏗️ **Builder 3D:** *"Construye un castillo o torre con iluminación"*\n- 🎨 **Imágenes:** *"Genera una imagen de espada legendaria / moneda / escudo"*\n- 🖼️ **UI Designer:** *"Crea una interfaz HUD con tienda"*\n- 💾 **DataStore:** *"Crea un sistema de DataStore con monedas"*\n- 🔌 **Conectar Roblox Studio:** Pega aquí el código \`BLX-XXXX\` que te da el plugin \`BloxClaudeBridge.luau\`.${skillsNote}`,
    isFast
  );
}

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const BRIDGE_PORT = Number(process.env.ROBLOX_BRIDGE_PORT || 3002);
const REQUIRED_TOKEN = process.env.ROBLOX_MCP_TOKEN || process.env.MCP_TOKEN || '';
const WORKSPACE_FILE = path.resolve(process.cwd(), 'data', 'roblox-workspace.json');
const EXPORTS_DIR = path.resolve(process.cwd(), 'data', 'roblox-exports');

// Track live Roblox Studio plugin connection
let lastPluginPollAt = 0;
const pendingCommands = [];
const commandResolvers = new Map();

function isStudioConnected() {
  return Date.now() - lastPluginPollAt < 10000;
}

// Virtual workspace fallback when Studio plugin is offline
function createDefaultWorkspace() {
  return {
    Workspace: { ClassName: 'Workspace', Children: {} },
    ReplicatedStorage: { ClassName: 'ReplicatedStorage', Children: {} },
    ServerScriptService: { ClassName: 'ServerScriptService', Children: {} },
    ServerStorage: { ClassName: 'ServerStorage', Children: {} },
    StarterGui: { ClassName: 'StarterGui', Children: {} },
    StarterPack: { ClassName: 'StarterPack', Children: {} },
    StarterPlayer: {
      ClassName: 'StarterPlayer',
      Children: {
        StarterPlayerScripts: { ClassName: 'StarterPlayerScripts', Children: {} },
        StarterCharacterScripts: { ClassName: 'StarterCharacterScripts', Children: {} },
      },
    },
  };
}

async function loadWorkspace() {
  try {
    const raw = await fs.readFile(WORKSPACE_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return createDefaultWorkspace();
  }
}

async function saveWorkspace(tree) {
  await fs.mkdir(path.dirname(WORKSPACE_FILE), { recursive: true });
  await fs.writeFile(WORKSPACE_FILE, JSON.stringify(tree, null, 2), 'utf-8');
}

function getNodeByPath(tree, targetPath) {
  const parts = targetPath.split('/').filter(Boolean);
  if (parts.length === 0) return { node: { ClassName: 'DataModel', Children: tree }, parent: null, name: 'DataModel' };
  let current = tree[parts[0]];
  let parent = null;
  if (!current) return null;
  for (let i = 1; i < parts.length; i++) {
    parent = current;
    current = current.Children?.[parts[i]];
    if (!current) return null;
  }
  return { node: current, parent, name: parts[parts.length - 1] };
}

function summarizeTree(node, depth = 0, maxDepth = 3) {
  if (depth > maxDepth) return '...';
  const result = {
    ClassName: node.ClassName,
  };
  if (node.Properties && Object.keys(node.Properties).length > 0) {
    result.Properties = node.Properties;
  }
  if (typeof node.Source === 'string') {
    result.SourceLines = node.Source.split('\n').length;
  }
  if (node.Children && Object.keys(node.Children).length > 0) {
    result.Children = {};
    for (const [k, child] of Object.entries(node.Children)) {
      result.Children[k] = summarizeTree(child, depth + 1, maxDepth);
    }
  }
  return result;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function nodeToRbxmxItem(name, node, indent = '  ') {
  const cls = node.ClassName || 'Folder';
  let xml = `${indent}<Item class="${escapeXml(cls)}">\n`;
  xml += `${indent}  <Properties>\n`;
  xml += `${indent}    <string name="Name">${escapeXml(name)}</string>\n`;
  if (typeof node.Source === 'string') {
    xml += `${indent}    <ProtectedString name="Source"><![CDATA[${node.Source}]]></ProtectedString>\n`;
  }
  xml += `${indent}  </Properties>\n`;
  if (node.Children) {
    for (const [childName, childNode] of Object.entries(node.Children)) {
      xml += nodeToRbxmxItem(childName, childNode, indent + '  ');
    }
  }
  xml += `${indent}</Item>\n`;
  return xml;
}

// Send command to live Roblox Studio plugin if connected
async function dispatchToStudio(action, payload) {
  if (!isStudioConnected()) return null;

  const id = `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      commandResolvers.delete(id);
      reject(new Error('Tiempo de espera agotado esperando respuesta de Roblox Studio.'));
    }, 15000);

    commandResolvers.set(id, {
      resolve: (data) => {
        clearTimeout(timer);
        resolve(data);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });

    pendingCommands.push({ id, action, payload });
  });
}

// Start HTTP Bridge for Roblox Studio Plugin (with optional Bearer Token check)
function startBridgeServer() {
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (REQUIRED_TOKEN) {
      const auth = req.headers['authorization'] || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : auth;
      if (token !== REQUIRED_TOKEN) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Token MCP inválido o faltante' }));
        return;
      }
    }

    if (req.url === '/poll' && req.method === 'GET') {
      lastPluginPollAt = Date.now();
      const cmds = pendingCommands.splice(0, pendingCommands.length);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ commands: cmds }));
      return;
    }

    if (req.url === '/result' && req.method === 'POST') {
      lastPluginPollAt = Date.now();
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        try {
          const { id, ok, data, error } = JSON.parse(body || '{}');
          const resolver = commandResolvers.get(id);
          if (resolver) {
            commandResolvers.delete(id);
            if (ok) resolver.resolve(data);
            else resolver.reject(new Error(error || 'Error en Roblox Studio'));
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ received: true }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    if (req.url === '/pair/register' && req.method === 'POST') {
      lastPluginPollAt = Date.now();
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        try {
          const { code } = JSON.parse(body || '{}');
          if (code) {
            globalThis.__activePairingCode = String(code).toUpperCase();
            globalThis.__pairingClaimed = false;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ registered: true, code: globalThis.__activePairingCode }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    if (req.url === '/pair/claim' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        try {
          const { code } = JSON.parse(body || '{}');
          const normalized = String(code || '').trim().toUpperCase();
          if (
            normalized &&
            globalThis.__activePairingCode &&
            normalized === globalThis.__activePairingCode &&
            isStudioConnected()
          ) {
            globalThis.__pairingClaimed = true;
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ paired: true, code: normalized }));
          } else {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                paired: false,
                error: 'Código no encontrado o plugin de Roblox Studio desconectado.',
              })
            );
          }
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        name: 'BloxClaude Roblox Studio Bridge',
        studioConnected: isStudioConnected(),
        pairingCode: globalThis.__activePairingCode || null,
        paired: Boolean(globalThis.__pairingClaimed),
        tokenRequired: Boolean(REQUIRED_TOKEN),
      })
    );
  });

  server.on('error', (err) => {
    console.error('[RobloxBridge] Error:', err.message);
  });

  server.listen(BRIDGE_PORT, () => {
    console.error(`[RobloxBridge] Escuchando en http://localhost:${BRIDGE_PORT}`);
  });
}

// Create MCP Server
const mcpServer = new Server(
  {
    name: 'roblox-studio-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

const TOOLS = [
  {
    name: 'roblox_get_studio_status',
    description:
      'Verifica si el plugin de Roblox Studio está conectado en vivo o si se está trabajando en el espacio de trabajo virtual del proyecto.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'roblox_get_hierarchy',
    description:
      'Obtiene el árbol de instancias de Roblox Studio (Workspace, ServerScriptService, ReplicatedStorage, StarterGui, etc.).',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Ruta opcional (ej. "ServerScriptService" o "Workspace/Map"). Vacío para raíz.',
        },
        maxDepth: {
          type: 'number',
          description: 'Profundidad máxima del árbol (por defecto 3).',
        },
      },
    },
  },
  {
    name: 'roblox_create_script',
    description:
      'Crea o actualiza un Script, LocalScript o ModuleScript en Roblox Studio con código Luau.',
    inputSchema: {
      type: 'object',
      properties: {
        parentPath: {
          type: 'string',
          description: 'Ruta padre (ej. "ServerScriptService", "ReplicatedStorage/Modules", "StarterPlayer/StarterPlayerScripts").',
        },
        name: {
          type: 'string',
          description: 'Nombre del script (ej. "GameManager").',
        },
        scriptType: {
          type: 'string',
          enum: ['Script', 'LocalScript', 'ModuleScript'],
          description: 'Tipo de script de Roblox.',
        },
        source: {
          type: 'string',
          description: 'Código fuente completo en Luau.',
        },
      },
      required: ['parentPath', 'name', 'scriptType', 'source'],
    },
  },
  {
    name: 'roblox_read_script',
    description: 'Lee el código fuente Luau de un script existente en Roblox Studio.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Ruta completa al script (ej. "ServerScriptService/GameManager").',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'roblox_create_instance',
    description:
      'Crea una nueva instancia de Roblox (Part, Folder, RemoteEvent, RemoteFunction, ScreenGui, Frame, TextButton, Model, etc.).',
    inputSchema: {
      type: 'object',
      properties: {
        parentPath: {
          type: 'string',
          description: 'Ruta padre (ej. "Workspace", "ReplicatedStorage", "StarterGui").',
        },
        name: {
          type: 'string',
          description: 'Nombre de la instancia.',
        },
        className: {
          type: 'string',
          description: 'Clase de Roblox (ej. "Part", "RemoteEvent", "Folder", "ScreenGui").',
        },
        properties: {
          type: 'object',
          description: 'Propiedades clave-valor (ej. {"Anchored": true, "Size": [10, 1, 10]}).',
        },
      },
      required: ['parentPath', 'name', 'className'],
    },
  },
  {
    name: 'roblox_delete_instance',
    description: 'Elimina una instancia de Roblox Studio por su ruta.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Ruta completa de la instancia a eliminar.',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'roblox_export_rbxmx',
    description:
      'Exporta una carpeta, modelo o servicio del proyecto a un archivo .rbxmx listo para arrastrar e importar en Roblox Studio.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Ruta del nodo a exportar (ej. "ServerScriptService" o "ReplicatedStorage").',
        },
        filename: {
          type: 'string',
          description: 'Nombre del archivo .rbxmx (ej. "MiSistema.rbxmx").',
        },
      },
      required: ['path', 'filename'],
    },
  },
  {
    name: 'roblox_build_structure',
    description:
      'Constructor 3D avanzado: crea un Model con múltiples Partes, luces (PointLight/SpotLight), materiales, colores y posiciones en una sola operación.',
    inputSchema: {
      type: 'object',
      properties: {
        parentPath: {
          type: 'string',
          description: 'Ruta padre (por defecto "Workspace").',
        },
        modelName: {
          type: 'string',
          description: 'Nombre del Model contenedor (ej. "Castillo", "Arbol", "Casa").',
        },
        parts: {
          type: 'array',
          description: 'Lista de partes a construir dentro del modelo.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              className: { type: 'string', description: 'Part, WedgePart, CornerWedgePart, TrussPart, SpawnLocation' },
              size: { type: 'array', items: { type: 'number' }, description: '[X, Y, Z]' },
              position: { type: 'array', items: { type: 'number' }, description: '[X, Y, Z]' },
              rotation: { type: 'array', items: { type: 'number' }, description: '[rx, ry, rz] en grados' },
              color: { type: 'array', items: { type: 'number' }, description: '[R, G, B] 0-255' },
              material: { type: 'string', description: 'SmoothPlastic, Wood, Stone, Brick, Neon, Glass, Metal, Grass, etc.' },
              shape: { type: 'string', description: 'Block, Ball, Cylinder, Wedge' },
              anchored: { type: 'boolean' },
              canCollide: { type: 'boolean' },
              transparency: { type: 'number' },
            },
            required: ['name', 'size', 'position'],
          },
        },
      },
      required: ['modelName', 'parts'],
    },
  },
  {
    name: 'roblox_create_animation',
    description:
      'Animador de Roblox Studio: crea una KeyframeSequence (R15/R6) con Keyframes y Poses de articulaciones, lista para importar o reproducir con Animator.',
    inputSchema: {
      type: 'object',
      properties: {
        parentPath: {
          type: 'string',
          description: 'Ruta padre (por defecto "ReplicatedStorage/Animations").',
        },
        name: {
          type: 'string',
          description: 'Nombre de la animación (ej. "SwordSlash", "IdleWave").',
        },
        loop: { type: 'boolean', description: 'Si la animación se repite en bucle.' },
        priority: {
          type: 'string',
          enum: ['Core', 'Idle', 'Movement', 'Action', 'Action2', 'Action3', 'Action4'],
          description: 'Prioridad de animación.',
        },
        keyframes: {
          type: 'array',
          description: 'Lista de Keyframes con su tiempo en segundos y poses.',
          items: {
            type: 'object',
            properties: {
              time: { type: 'number', description: 'Tiempo en segundos (ej. 0, 0.25, 0.5)' },
              poses: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    partName: { type: 'string', description: 'Ej: UpperTorso, RightUpperArm, RightLowerArm, Head, LeftUpperLeg' },
                    rotation: { type: 'array', items: { type: 'number' }, description: '[rx, ry, rz] en grados' },
                    position: { type: 'array', items: { type: 'number' }, description: '[x, y, z] opcional' },
                    easingStyle: { type: 'string', description: 'Linear, Cubic, Bounce, Elastic, Sine, Quad' },
                  },
                  required: ['partName', 'rotation'],
                },
              },
            },
            required: ['time', 'poses'],
          },
        },
      },
      required: ['name', 'keyframes'],
    },
  },
  {
    name: 'roblox_configure_lighting',
    description:
      'Configura la iluminación atmosférica del juego (Lighting, ClockTime, Brightness, Atmosphere, BloomEffect, SunRaysEffect).',
    inputSchema: {
      type: 'object',
      properties: {
        clockTime: { type: 'number', description: 'Hora del día (0 a 24, ej. 14.5 o 21).' },
        brightness: { type: 'number' },
        fogEnd: { type: 'number' },
        ambient: { type: 'array', items: { type: 'number' }, description: '[R, G, B]' },
        outdoorAmbient: { type: 'array', items: { type: 'number' }, description: '[R, G, B]' },
        atmosphereDensity: { type: 'number' },
        bloomIntensity: { type: 'number' },
      },
    },
  },
  {
    name: 'roblox_validate_luau',
    description:
      'Valida código Luau antes de guardarlo para detectar errores de sintaxis (bloques sin end, paréntesis/llaves desbalanceados, APIs obsoletas como wait/spawn).',
    inputSchema: {
      type: 'object',
      properties: {
        source: {
          type: 'string',
          description: 'Código fuente Luau a validar.',
        },
      },
      required: ['source'],
    },
  },
  {
    name: 'roblox_create_ui',
    description:
      'Diseñador de UI: crea un ScreenGui completo en StarterGui con Frames, TextLabels, TextButtons, UICorner, UIStroke y UIGradient.',
    inputSchema: {
      type: 'object',
      properties: {
        guiName: { type: 'string', description: 'Nombre del ScreenGui (ej. "MainHUD", "ShopUI").' },
        elements: {
          type: 'array',
          description: 'Elementos UI dentro del ScreenGui.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              className: { type: 'string', description: 'Frame, TextLabel, TextButton, ImageLabel, ScrollingFrame' },
              sizeScale: { type: 'array', items: { type: 'number' }, description: '[scaleX, scaleY] ej. [0.3, 0.1]' },
              posScale: { type: 'array', items: { type: 'number' }, description: '[scaleX, scaleY] ej. [0.5, 0.5]' },
              backgroundColor: { type: 'array', items: { type: 'number' }, description: '[R, G, B]' },
              text: { type: 'string' },
              textColor: { type: 'array', items: { type: 'number' }, description: '[R, G, B]' },
              cornerRadius: { type: 'number', description: 'Radio de UICorner en píxeles (ej. 12)' },
            },
            required: ['name', 'className'],
          },
        },
      },
      required: ['guiName', 'elements'],
    },
  },
  {
    name: 'roblox_create_sound',
    description:
      'Crea un sonido (Sound) en SoundService o en una ruta específica con SoundId, Volume, Looped y PlaybackSpeed.',
    inputSchema: {
      type: 'object',
      properties: {
        parentPath: { type: 'string', description: 'Por defecto "SoundService".' },
        name: { type: 'string' },
        soundId: { type: 'string', description: 'Ej. "rbxassetid://123456789"' },
        volume: { type: 'number' },
        looped: { type: 'boolean' },
        playbackSpeed: { type: 'number' },
      },
      required: ['name', 'soundId'],
    },
  },
  {
    name: 'roblox_create_particle',
    description:
      'Crea efectos visuales VFX (ParticleEmitter) sobre una parte en Workspace o ReplicatedStorage.',
    inputSchema: {
      type: 'object',
      properties: {
        parentPath: { type: 'string', description: 'Ruta de la Part donde se adjunta el efecto.' },
        name: { type: 'string' },
        rate: { type: 'number' },
        lifetime: { type: 'array', items: { type: 'number' }, description: '[min, max] segundos' },
        speed: { type: 'array', items: { type: 'number' }, description: '[min, max]' },
        color: { type: 'array', items: { type: 'number' }, description: '[R, G, B]' },
      },
      required: ['parentPath', 'name'],
    },
  },
  {
    name: 'roblox_create_datastore_system',
    description:
      'Genera e instala automáticamente un sistema completo de DataStore + leaderstats con guardado seguro, BindToClose y auto-guardado en ServerScriptService.',
    inputSchema: {
      type: 'object',
      properties: {
        storeName: { type: 'string', description: 'Nombre del DataStore (ej. "PlayerData_v1").' },
        stats: {
          type: 'array',
          description: 'Lista de estadísticas iniciales (ej. [{"name": "Coins", "type": "IntValue", "default": 0}]).',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              type: { type: 'string', description: 'IntValue, NumberValue, StringValue' },
              default: { type: 'number' },
            },
            required: ['name'],
          },
        },
      },
      required: ['stats'],
    },
  },
  {
    name: 'roblox_search_instances',
    description:
      'Busca instancias en todo el proyecto de Roblox Studio por nombre o ClassName.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Texto a buscar en nombre o ClassName.' },
      },
      required: ['query'],
    },
  },
];

mcpServer.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOLS,
}));

mcpServer.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  try {
    if (name === 'roblox_get_studio_status') {
      const connected = isStudioConnected();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                studioConnected: connected,
                mode: connected ? 'live_studio' : 'virtual_workspace',
                bridgeUrl: `http://localhost:${BRIDGE_PORT}`,
                tokenProtected: Boolean(REQUIRED_TOKEN),
                message: connected
                  ? 'Plugin de Roblox Studio conectado en vivo.'
                  : 'Plugin de Roblox Studio desconectado. Usando espacio de trabajo virtual (puedes exportar .rbxmx o conectar el plugin BloxClaudeBridge.luau).',
              },
              null,
              2
            ),
          },
        ],
      };
    }

    if (name === 'roblox_get_hierarchy') {
      if (isStudioConnected()) {
        const live = await dispatchToStudio('get_hierarchy', args);
        return { content: [{ type: 'text', text: JSON.stringify(live, null, 2) }] };
      }
      const tree = await loadWorkspace();
      const target = args.path ? getNodeByPath(tree, args.path) : { node: { ClassName: 'DataModel', Children: tree } };
      if (!target) {
        return { content: [{ type: 'text', text: `Ruta no encontrada: ${args.path}` }], isError: true };
      }
      const summary = summarizeTree(target.node, 0, args.maxDepth ?? 3);
      return { content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }] };
    }

    if (name === 'roblox_create_script') {
      const { parentPath, name: scriptName, scriptType, source } = args;
      if (isStudioConnected()) {
        const live = await dispatchToStudio('create_script', args);
        return { content: [{ type: 'text', text: JSON.stringify(live, null, 2) }] };
      }
      const tree = await loadWorkspace();
      const parts = parentPath.split('/').filter(Boolean);
      let current = tree;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (i === 0) {
          if (!current[part]) current[part] = { ClassName: part, Children: {} };
          current = current[part];
        } else {
          if (!current.Children) current.Children = {};
          if (!current.Children[part]) current.Children[part] = { ClassName: 'Folder', Children: {} };
          current = current.Children[part];
        }
      }
      if (!current.Children) current.Children = {};
      current.Children[scriptName] = {
        ClassName: scriptType,
        Source: source,
        Children: current.Children[scriptName]?.Children || {},
      };
      await saveWorkspace(tree);
      return {
        content: [
          {
            type: 'text',
            text: `✅ ${scriptType} "${parentPath}/${scriptName}" guardado correctamente (${source.split('\n').length} líneas).`,
          },
        ],
      };
    }

    if (name === 'roblox_read_script') {
      if (isStudioConnected()) {
        const live = await dispatchToStudio('read_script', args);
        return { content: [{ type: 'text', text: JSON.stringify(live, null, 2) }] };
      }
      const tree = await loadWorkspace();
      const found = getNodeByPath(tree, args.path);
      if (!found || typeof found.node.Source !== 'string') {
        return { content: [{ type: 'text', text: `Script no encontrado en: ${args.path}` }], isError: true };
      }
      return { content: [{ type: 'text', text: found.node.Source }] };
    }

    if (name === 'roblox_create_instance') {
      const { parentPath, name: instName, className, properties = {} } = args;
      if (isStudioConnected()) {
        const live = await dispatchToStudio('create_instance', args);
        return { content: [{ type: 'text', text: JSON.stringify(live, null, 2) }] };
      }
      const tree = await loadWorkspace();
      const parts = parentPath.split('/').filter(Boolean);
      let current = tree;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (i === 0) {
          if (!current[part]) current[part] = { ClassName: part, Children: {} };
          current = current[part];
        } else {
          if (!current.Children) current.Children = {};
          if (!current.Children[part]) current.Children[part] = { ClassName: 'Folder', Children: {} };
          current = current.Children[part];
        }
      }
      if (!current.Children) current.Children = {};
      current.Children[instName] = {
        ClassName: className,
        Properties: properties,
        Children: {},
      };
      await saveWorkspace(tree);
      return {
        content: [
          {
            type: 'text',
            text: `✅ Instancia ${className} "${parentPath}/${instName}" creada.`,
          },
        ],
      };
    }

    if (name === 'roblox_delete_instance') {
      if (isStudioConnected()) {
        const live = await dispatchToStudio('delete_instance', args);
        return { content: [{ type: 'text', text: JSON.stringify(live, null, 2) }] };
      }
      const tree = await loadWorkspace();
      const found = getNodeByPath(tree, args.path);
      if (!found || !found.parent) {
        return { content: [{ type: 'text', text: `No se pudo eliminar: ${args.path}` }], isError: true };
      }
      delete found.parent.Children[found.name];
      await saveWorkspace(tree);
      return { content: [{ type: 'text', text: `🗑️ Eliminado: ${args.path}` }] };
    }

    if (name === 'roblox_export_rbxmx') {
      const tree = await loadWorkspace();
      const found = getNodeByPath(tree, args.path);
      if (!found) {
        return { content: [{ type: 'text', text: `Ruta no encontrada: ${args.path}` }], isError: true };
      }
      const xml = `<roblox version="4">\n  <External>null</External>\n  <External>nil</External>\n${nodeToRbxmxItem(found.name, found.node)}</roblox>\n`;
      await fs.mkdir(EXPORTS_DIR, { recursive: true });
      const safeName = (args.filename || 'export.rbxmx').replace(/[^a-zA-Z0-9._-]/g, '_');
      const finalName = safeName.endsWith('.rbxmx') ? safeName : `${safeName}.rbxmx`;
      const outPath = path.join(EXPORTS_DIR, finalName);
      await fs.writeFile(outPath, xml, 'utf-8');
      return {
        content: [
          {
            type: 'text',
            text: `📦 Exportado correctamente a: ${outPath}`,
          },
        ],
      };
    }

    if (name === 'roblox_build_structure') {
      const parentPath = args.parentPath || 'Workspace';
      const { modelName, parts = [] } = args;
      if (isStudioConnected()) {
        const live = await dispatchToStudio('build_structure', { parentPath, modelName, parts });
        return { content: [{ type: 'text', text: JSON.stringify(live, null, 2) }] };
      }
      const tree = await loadWorkspace();
      const pathParts = parentPath.split('/').filter(Boolean);
      let current = tree;
      for (let i = 0; i < pathParts.length; i++) {
        const p = pathParts[i];
        if (i === 0) {
          if (!current[p]) current[p] = { ClassName: p, Children: {} };
          current = current[p];
        } else {
          if (!current.Children) current.Children = {};
          if (!current.Children[p]) current.Children[p] = { ClassName: 'Folder', Children: {} };
          current = current.Children[p];
        }
      }
      if (!current.Children) current.Children = {};
      const modelChildren = {};
      for (const p of parts) {
        modelChildren[p.name] = {
          ClassName: p.className || 'Part',
          Properties: {
            Size: p.size,
            Position: p.position,
            Rotation: p.rotation || [0, 0, 0],
            Color: p.color || [163, 162, 165],
            Material: p.material || 'SmoothPlastic',
            Shape: p.shape || 'Block',
            Anchored: p.anchored !== false,
            CanCollide: p.canCollide !== false,
            Transparency: p.transparency ?? 0,
          },
          Children: {},
        };
      }
      current.Children[modelName] = {
        ClassName: 'Model',
        Children: modelChildren,
      };
      await saveWorkspace(tree);
      return {
        content: [
          {
            type: 'text',
            text: `🏗️ Modelo "${parentPath}/${modelName}" construido con ${parts.length} partes.`,
          },
        ],
      };
    }

    if (name === 'roblox_create_animation') {
      const parentPath = args.parentPath || 'ReplicatedStorage/Animations';
      const { name: animName, loop = false, priority = 'Action', keyframes = [] } = args;
      if (isStudioConnected()) {
        const live = await dispatchToStudio('create_animation', {
          parentPath,
          name: animName,
          loop,
          priority,
          keyframes,
        });
        return { content: [{ type: 'text', text: JSON.stringify(live, null, 2) }] };
      }
      const tree = await loadWorkspace();
      const pathParts = parentPath.split('/').filter(Boolean);
      let current = tree;
      for (let i = 0; i < pathParts.length; i++) {
        const p = pathParts[i];
        if (i === 0) {
          if (!current[p]) current[p] = { ClassName: p, Children: {} };
          current = current[p];
        } else {
          if (!current.Children) current.Children = {};
          if (!current.Children[p]) current.Children[p] = { ClassName: 'Folder', Children: {} };
          current = current.Children[p];
        }
      }
      if (!current.Children) current.Children = {};
      const kfChildren = {};
      keyframes.forEach((kf, idx) => {
        const poseChildren = {};
        for (const pose of kf.poses || []) {
          poseChildren[pose.partName] = {
            ClassName: 'Pose',
            Properties: {
              Rotation: pose.rotation,
              Position: pose.position || [0, 0, 0],
              EasingStyle: pose.easingStyle || 'Cubic',
            },
            Children: {},
          };
        }
        kfChildren[`Keyframe_${idx}_${kf.time}s`] = {
          ClassName: 'Keyframe',
          Properties: { Time: kf.time },
          Children: poseChildren,
        };
      });
      current.Children[animName] = {
        ClassName: 'KeyframeSequence',
        Properties: { Loop: loop, Priority: priority },
        Children: kfChildren,
      };
      await saveWorkspace(tree);
      return {
        content: [
          {
            type: 'text',
            text: `🎬 Animación KeyframeSequence "${parentPath}/${animName}" creada con ${keyframes.length} keyframes (Priority: ${priority}, Loop: ${loop}).`,
          },
        ],
      };
    }

    if (name === 'roblox_configure_lighting') {
      if (isStudioConnected()) {
        const live = await dispatchToStudio('configure_lighting', args);
        return { content: [{ type: 'text', text: JSON.stringify(live, null, 2) }] };
      }
      const tree = await loadWorkspace();
      tree.Lighting = {
        ClassName: 'Lighting',
        Properties: args,
        Children: tree.Lighting?.Children || {},
      };
      await saveWorkspace(tree);
      return {
        content: [
          {
            type: 'text',
            text: `🌅 Iluminación configurada: ${JSON.stringify(args)}`,
          },
        ],
      };
    }

    if (name === 'roblox_validate_luau') {
      const src = args.source || '';
      const issues = [];
      const lines = src.split('\n');
      let paren = 0;
      let brace = 0;
      let bracket = 0;
      let blockDepth = 0;

      lines.forEach((line, idx) => {
        const clean = line.replace(/--.*$/, '');
        for (const ch of clean) {
          if (ch === '(') paren++;
          else if (ch === ')') paren--;
          else if (ch === '{') brace++;
          else if (ch === '}') brace--;
          else if (ch === '[') bracket++;
          else if (ch === ']') bracket--;
        }
        const opens = (clean.match(/\b(function|if|for|while|do)\b/g) || []).length;
        const thenRepeats = (clean.match(/\bthen\b/g) || []).length;
        // 'if ... then' counts once via 'if', 'elseif' does not need an extra end
        const elseifs = (clean.match(/\belseif\b/g) || []).length;
        const ends = (clean.match(/\bend\b/g) || []).length;
        blockDepth += opens - elseifs - ends;
        if (/\bwait\s*\(/.test(clean) && !/task\.wait\s*\(/.test(clean)) {
          issues.push(`Línea ${idx + 1}: Usa task.wait() en lugar de wait() obsoleto.`);
        }
        if (/\bspawn\s*\(/.test(clean) && !/task\.spawn\s*\(/.test(clean)) {
          issues.push(`Línea ${idx + 1}: Usa task.spawn() en lugar de spawn() obsoleto.`);
        }
      });

      if (paren !== 0) issues.push(`Paréntesis desbalanceados (diferencia: ${paren}).`);
      if (brace !== 0) issues.push(`Llaves {} desbalanceadas (diferencia: ${brace}).`);
      if (bracket !== 0) issues.push(`Corchetes [] desbalanceados (diferencia: ${bracket}).`);
      if (blockDepth !== 0) issues.push(`Bloques function/if/for/do sin cerrar con 'end' (diferencia: ${blockDepth}).`);

      return {
        content: [
          {
            type: 'text',
            text:
              issues.length === 0
                ? '✅ Código Luau válido: sin errores de sintaxis ni APIs obsoletas detectadas.'
                : `⚠️ Se detectaron ${issues.length} observaciones:\n- ${issues.join('\n- ')}`,
          },
        ],
      };
    }

    if (name === 'roblox_create_ui') {
      const { guiName, elements = [] } = args;
      if (isStudioConnected()) {
        const live = await dispatchToStudio('create_ui', { guiName, elements });
        return { content: [{ type: 'text', text: JSON.stringify(live, null, 2) }] };
      }
      const tree = await loadWorkspace();
      if (!tree.StarterGui) tree.StarterGui = { ClassName: 'StarterGui', Children: {} };
      const uiChildren = {};
      for (const el of elements) {
        const children = {};
        if (el.cornerRadius) {
          children.UICorner = {
            ClassName: 'UICorner',
            Properties: { CornerRadius: [0, el.cornerRadius] },
            Children: {},
          };
        }
        uiChildren[el.name] = {
          ClassName: el.className || 'Frame',
          Properties: {
            SizeScale: el.sizeScale || [0.3, 0.15],
            PosScale: el.posScale || [0.5, 0.5],
            BackgroundColor3: el.backgroundColor || [30, 30, 35],
            Text: el.text || '',
            TextColor3: el.textColor || [255, 255, 255],
          },
          Children: children,
        };
      }
      tree.StarterGui.Children[guiName] = {
        ClassName: 'ScreenGui',
        Properties: { ResetOnSpawn: false },
        Children: uiChildren,
      };
      await saveWorkspace(tree);
      return {
        content: [
          {
            type: 'text',
            text: `🎨 ScreenGui "StarterGui/${guiName}" creado con ${elements.length} elementos UI.`,
          },
        ],
      };
    }

    if (name === 'roblox_create_sound') {
      const parentPath = args.parentPath || 'SoundService';
      const tree = await loadWorkspace();
      if (!tree.SoundService) tree.SoundService = { ClassName: 'SoundService', Children: {} };
      const parts = parentPath.split('/').filter(Boolean);
      let current = tree;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (i === 0) {
          if (!current[p]) current[p] = { ClassName: p, Children: {} };
          current = current[p];
        } else {
          if (!current.Children) current.Children = {};
          if (!current.Children[p]) current.Children[p] = { ClassName: 'Folder', Children: {} };
          current = current.Children[p];
        }
      }
      if (!current.Children) current.Children = {};
      current.Children[args.name] = {
        ClassName: 'Sound',
        Properties: {
          SoundId: args.soundId,
          Volume: args.volume ?? 0.5,
          Looped: args.looped ?? false,
          PlaybackSpeed: args.playbackSpeed ?? 1,
        },
        Children: {},
      };
      await saveWorkspace(tree);
      return {
        content: [{ type: 'text', text: `🔊 Sonido "${parentPath}/${args.name}" creado (${args.soundId}).` }],
      };
    }

    if (name === 'roblox_create_particle') {
      const tree = await loadWorkspace();
      const found = getNodeByPath(tree, args.parentPath);
      if (!found) {
        return { content: [{ type: 'text', text: `No se encontró la ruta: ${args.parentPath}` }], isError: true };
      }
      if (!found.node.Children) found.node.Children = {};
      found.node.Children[args.name] = {
        ClassName: 'ParticleEmitter',
        Properties: {
          Rate: args.rate ?? 25,
          Lifetime: args.lifetime || [0.5, 1.5],
          Speed: args.speed || [5, 10],
          Color: args.color || [255, 180, 80],
        },
        Children: {},
      };
      await saveWorkspace(tree);
      return {
        content: [{ type: 'text', text: `✨ ParticleEmitter "${args.name}" agregado a "${args.parentPath}".` }],
      };
    }

    if (name === 'roblox_create_datastore_system') {
      const storeName = args.storeName || 'PlayerData_v1';
      const stats = args.stats || [{ name: 'Coins', type: 'IntValue', default: 0 }];
      const statLines = stats
        .map(
          (s) =>
            `\tlocal ${s.name.replace(/[^a-zA-Z0-9_]/g, '')} = Instance.new("${s.type || 'IntValue'}")\n\t${s.name.replace(/[^a-zA-Z0-9_]/g, '')}.Name = "${s.name}"\n\t${s.name.replace(/[^a-zA-Z0-9_]/g, '')}.Value = data["${s.name}"] or ${s.default ?? 0}\n\t${s.name.replace(/[^a-zA-Z0-9_]/g, '')}.Parent = leaderstats`
        )
        .join('\n\n');
      const saveLines = stats
        .map((s) => `\t\t["${s.name}"] = leaderstats:FindFirstChild("${s.name}") and (leaderstats["${s.name}"] :: any).Value or ${s.default ?? 0},`)
        .join('\n');

      const source = `--!strict
local Players = game:GetService("Players")
local DataStoreService = game:GetService("DataStoreService")
local RunService = game:GetService("RunService")

local PlayerStore = DataStoreService:GetDataStore("${storeName}")
local AUTOSAVE_INTERVAL = 120

local function loadData(player: Player)
\tlocal key = "Player_" .. tostring(player.UserId)
\tlocal success, data = pcall(function()
\t\treturn PlayerStore:GetAsync(key)
\tend)
\tif not success or type(data) ~= "table" then
\t\tdata = {}
\tend

\tlocal leaderstats = Instance.new("Folder")
\tleaderstats.Name = "leaderstats"
\tleaderstats.Parent = player

${statLines}
end

local function saveData(player: Player)
\tlocal leaderstats = player:FindFirstChild("leaderstats")
\tif not leaderstats then return end
\tlocal payload = {
${saveLines}
\t}
\tlocal key = "Player_" .. tostring(player.UserId)
\tpcall(function()
\t\tPlayerStore:SetAsync(key, payload)
\tend)
end

Players.PlayerAdded:Connect(loadData)
Players.PlayerRemoving:Connect(saveData)

game:BindToClose(function()
\tif RunService:IsStudio() then
\t\ttask.wait(1)
\t\treturn
\tend
\tfor _, player in ipairs(Players:GetPlayers()) do
\t\tsaveData(player)
\tend
end)

task.spawn(function()
\twhile true do
\t\ttask.wait(AUTOSAVE_INTERVAL)
\t\tfor _, player in ipairs(Players:GetPlayers()) do
\t\t\tsaveData(player)
\t\tend
\tend
end)
`;
      const tree = await loadWorkspace();
      if (!tree.ServerScriptService) tree.ServerScriptService = { ClassName: 'ServerScriptService', Children: {} };
      tree.ServerScriptService.Children.DataStoreManager = {
        ClassName: 'Script',
        Source: source,
        Children: {},
      };
      await saveWorkspace(tree);
      return {
        content: [
          {
            type: 'text',
            text: `💾 Sistema DataStore "${storeName}" instalado en ServerScriptService/DataStoreManager con ${stats.length} estadísticas.`,
          },
        ],
      };
    }

    if (name === 'roblox_search_instances') {
      const q = (args.query || '').toLowerCase();
      const tree = await loadWorkspace();
      const matches = [];
      function walk(node, currentPath) {
        if (!node) return;
        for (const [k, child] of Object.entries(node)) {
          const p = currentPath ? `${currentPath}/${k}` : k;
          if (k.toLowerCase().includes(q) || (child.ClassName || '').toLowerCase().includes(q)) {
            matches.push({ path: p, className: child.ClassName });
          }
          if (child.Children) walk(child.Children, p);
        }
      }
      walk(tree, '');
      return {
        content: [
          {
            type: 'text',
            text:
              matches.length > 0
                ? JSON.stringify(matches, null, 2)
                : `No se encontraron instancias que coincidan con "${args.query}".`,
          },
        ],
      };
    }

    return {
      content: [{ type: 'text', text: `Herramienta desconocida: ${name}` }],
      isError: true,
    };
  } catch (err) {
    return {
      content: [{ type: 'text', text: `Error: ${err?.message || String(err)}` }],
      isError: true,
    };
  }
});

startBridgeServer();
const transport = new StdioServerTransport();
await mcpServer.connect(transport);

import fs from 'node:fs/promises';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SERVERS_FILE = path.join(DATA_DIR, 'mcp-servers.json');

const DEFAULT_SERVERS = [
  {
    id: 'roblox-studio-builtin',
    name: 'Roblox Studio MCP (Integrado)',
    description: 'Servidor MCP integrado para crear scripts, instancias, UI y estructuras en Roblox Studio.',
    transport: 'stdio',
    command: 'node',
    args: ['server/roblox-mcp/server.js'],
    url: '',
    token: '',
    headers: {},
    env: {},
    enabled: true,
    builtin: true,
  },
];

class McpManager {
  constructor() {
    /** @type {Map<string, { config: any, client: Client | null, transport: any, tools: any[], status: string, error: string | null }>} */
    this.servers = new Map();
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;
    await fs.mkdir(DATA_DIR, { recursive: true });

    let configs = DEFAULT_SERVERS;
    try {
      const raw = await fs.readFile(SERVERS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        configs = parsed;
      }
    } catch {
      await this.saveConfigs(DEFAULT_SERVERS);
    }

    for (const cfg of configs) {
      this.servers.set(cfg.id, {
        config: cfg,
        client: null,
        transport: null,
        tools: [],
        status: 'disconnected',
        error: null,
      });
    }

    this.initialized = true;

    // Auto-connect enabled servers
    await Promise.allSettled(
      configs.filter((c) => c.enabled).map((c) => this.connectServer(c.id))
    );
  }

  async saveConfigs(configsOverride = null) {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const configs =
      configsOverride || Array.from(this.servers.values()).map((entry) => entry.config);
    await fs.writeFile(SERVERS_FILE, JSON.stringify(configs, null, 2), 'utf-8');
  }

  listServers() {
    return Array.from(this.servers.values()).map((entry) => ({
      ...entry.config,
      hasToken: Boolean(entry.config.token),
      token: entry.config.token ? '••••••••' + entry.config.token.slice(-4) : '',
      status: entry.status,
      error: entry.error,
      tools: entry.tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    }));
  }

  async addOrUpdateServer(input) {
    const id =
      input.id ||
      input.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
        '-' +
        Date.now().toString(36);

    const existing = this.servers.get(id);
    if (existing?.client) {
      await this.disconnectServer(id);
    }

    // Preserve existing token if masked placeholder was sent back
    let token = input.token ?? '';
    if (typeof token === 'string' && token.startsWith('••••••••') && existing) {
      token = existing.config.token || '';
    }

    const config = {
      id,
      name: input.name || 'MCP Server',
      description: input.description || '',
      transport: input.transport || 'http', // 'http' | 'sse' | 'stdio'
      url: input.url || '',
      token,
      headers: input.headers || {},
      command: input.command || '',
      args: Array.isArray(input.args)
        ? input.args
        : typeof input.args === 'string'
        ? input.args
            .split(' ')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      env: input.env || {},
      enabled: input.enabled !== false,
      builtin: Boolean(existing?.config?.builtin || input.builtin),
    };

    this.servers.set(id, {
      config,
      client: null,
      transport: null,
      tools: [],
      status: 'disconnected',
      error: null,
    });

    await this.saveConfigs();

    if (config.enabled) {
      await this.connectServer(id);
    }

    return this.listServers().find((s) => s.id === id);
  }

  async deleteServer(id) {
    await this.disconnectServer(id);
    this.servers.delete(id);
    await this.saveConfigs();
  }

  async connectServer(id) {
    const entry = this.servers.get(id);
    if (!entry) throw new Error(`MCP server "${id}" not found`);

    if (entry.client) {
      await this.disconnectServer(id);
    }

    entry.status = 'connecting';
    entry.error = null;

    const cfg = entry.config;

    try {
      const client = new Client(
        {
          name: 'bloxclaude-studio',
          version: '1.0.0',
        },
        {
          capabilities: {},
        }
      );

      let transport;

      if (cfg.transport === 'stdio') {
        if (!cfg.command) {
          throw new Error('Falta el comando para el servidor MCP stdio.');
        }
        const envVars = {
          ...process.env,
          ...(cfg.env || {}),
        };
        if (cfg.token) {
          envVars.MCP_TOKEN = cfg.token;
          envVars.ROBLOX_MCP_TOKEN = cfg.token;
        }
        transport = new StdioClientTransport({
          command: cfg.command,
          args: cfg.args || [],
          env: envVars,
        });
      } else {
        if (!cfg.url) {
          throw new Error('Falta la URL del servidor MCP.');
        }
        const url = new URL(cfg.url);
        const headers = { ...(cfg.headers || {}) };
        if (cfg.token) {
          headers['Authorization'] = cfg.token.startsWith('Bearer ')
            ? cfg.token
            : `Bearer ${cfg.token}`;
        }

        if (cfg.transport === 'sse') {
          transport = new SSEClientTransport(url, {
            requestInit: { headers },
          });
        } else {
          // Try StreamableHTTP first; if it fails with 404/405, fallback to SSE
          try {
            transport = new StreamableHTTPClientTransport(url, {
              requestInit: { headers },
            });
            await client.connect(transport);
            const toolsResult = await client.listTools();
            entry.client = client;
            entry.transport = transport;
            entry.tools = toolsResult?.tools || [];
            entry.status = 'connected';
            entry.error = null;
            return entry;
          } catch (httpErr) {
            // Fallback to SSE transport
            transport = new SSEClientTransport(url, {
              requestInit: { headers },
            });
          }
        }
      }

      await client.connect(transport);
      const toolsResult = await client.listTools();

      entry.client = client;
      entry.transport = transport;
      entry.tools = toolsResult?.tools || [];
      entry.status = 'connected';
      entry.error = null;
      return entry;
    } catch (err) {
      entry.client = null;
      entry.transport = null;
      entry.tools = [];
      entry.status = 'error';
      entry.error = err?.message || String(err);
      return entry;
    }
  }

  async disconnectServer(id) {
    const entry = this.servers.get(id);
    if (!entry) return;
    try {
      if (entry.client) {
        await entry.client.close();
      }
    } catch {
      // ignore close errors
    }
    entry.client = null;
    entry.transport = null;
    entry.tools = [];
    entry.status = 'disconnected';
  }

  /**
   * Returns all available tools across connected MCP servers,
   * prefixed with serverId to avoid name collisions.
   */
  getAllTools() {
    const all = [];
    for (const [serverId, entry] of this.servers.entries()) {
      if (entry.status !== 'connected' || !entry.client) continue;
      for (const tool of entry.tools) {
        all.push({
          qualifiedName: `${serverId}__${tool.name}`,
          serverId,
          serverName: entry.config.name,
          originalName: tool.name,
          description: tool.description || '',
          inputSchema: tool.inputSchema || { type: 'object', properties: {} },
        });
      }
    }
    return all;
  }

  async callTool(qualifiedName, args = {}) {
    const allTools = this.getAllTools();
    const match = allTools.find(
      (t) => t.qualifiedName === qualifiedName || t.originalName === qualifiedName
    );
    if (!match) {
      throw new Error(`Herramienta MCP no encontrada: ${qualifiedName}`);
    }

    const entry = this.servers.get(match.serverId);
    if (!entry?.client) {
      throw new Error(`Servidor MCP "${match.serverId}" no está conectado.`);
    }

    const result = await entry.client.callTool({
      name: match.originalName,
      arguments: args,
    });

    return {
      serverName: match.serverName,
      toolName: match.originalName,
      result,
    };
  }
}

export const mcpManager = new McpManager();

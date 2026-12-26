import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs/promises';
import { mcpManager } from './mcpManager.js';
import { handleChatStream, DEFAULT_ROBLOX_SYSTEM_PROMPT } from './aiRouter.js';

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mcpServers: mcpManager.listServers().length,
    activeTools: mcpManager.getAllTools().length,
  });
});

// Default system prompt endpoint
app.get('/api/system-prompt', (_req, res) => {
  res.json({ systemPrompt: DEFAULT_ROBLOX_SYSTEM_PROMPT });
});

// MCP Server Management Endpoints
app.get('/api/mcp/servers', (_req, res) => {
  res.json({
    servers: mcpManager.listServers(),
    totalTools: mcpManager.getAllTools().length,
  });
});

app.post('/api/mcp/servers', async (req, res) => {
  try {
    const server = await mcpManager.addOrUpdateServer(req.body);
    res.json({ server, servers: mcpManager.listServers() });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Error al guardar el servidor MCP' });
  }
});

app.post('/api/mcp/servers/:id/connect', async (req, res) => {
  try {
    await mcpManager.connectServer(req.params.id);
    res.json({ servers: mcpManager.listServers() });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Error al conectar el servidor MCP' });
  }
});

app.post('/api/mcp/servers/:id/disconnect', async (req, res) => {
  try {
    await mcpManager.disconnectServer(req.params.id);
    res.json({ servers: mcpManager.listServers() });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Error al desconectar el servidor MCP' });
  }
});

app.delete('/api/mcp/servers/:id', async (req, res) => {
  try {
    await mcpManager.deleteServer(req.params.id);
    res.json({ servers: mcpManager.listServers() });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Error al eliminar el servidor MCP' });
  }
});

// Direct MCP tool invocation (e.g. "Send to Roblox Studio" button from Artifacts)
app.post('/api/mcp/call', async (req, res) => {
  try {
    const { toolName, args } = req.body;
    const result = await mcpManager.callTool(toolName, args || {});
    res.json({ ok: true, result });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Error al ejecutar herramienta MCP' });
  }
});

// Download Roblox Studio Luau Plugin
app.get('/api/roblox-plugin', async (_req, res) => {
  try {
    const pluginPath = path.resolve(process.cwd(), 'roblox-plugin', 'BloxClaudeBridge.luau');
    const content = await fs.readFile(pluginPath, 'utf-8');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="BloxClaudeBridge.luau"');
    res.send(content);
  } catch {
    res.status(404).json({ error: 'Plugin no encontrado' });
  }
});

// Streaming AI Chat Endpoint (SSE)
app.post('/api/chat', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const abortController = new AbortController();
  req.on('close', () => abortController.abort());

  const sendEvent = (event, data) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const { messages, provider, model, apiKey, baseUrl, systemPrompt } = req.body;
    await handleChatStream({
      messages: messages || [],
      provider,
      model,
      apiKey,
      baseUrl,
      systemPrompt,
      sendEvent,
      signal: abortController.signal,
    });
    sendEvent('done', {});
  } catch (err) {
    sendEvent('error', { message: err?.message || 'Error interno del servidor' });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// Serve built frontend in production
if (process.env.NODE_ENV === 'production') {
  const distDir = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

async function start() {
  await mcpManager.init();
  app.listen(PORT, () => {
    console.log(`🚀 BloxClaude Studio Backend corriendo en http://localhost:${PORT}`);
  });
}

start();

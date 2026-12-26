import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Square,
  Plug,
  Settings,
  Sun,
  Moon,
  ChevronDown,
  ChevronRight,
  Wrench,
  Gamepad2,
  Swords,
  Coins,
  Layers,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react';
import Sidebar from './components/Sidebar.jsx';
import McpModal from './components/McpModal.jsx';
import SkillsModal from './components/SkillsModal.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import ArtifactPanel from './components/ArtifactPanel.jsx';
import MarkdownMessage from './components/MarkdownMessage.jsx';

const ROBLOX_STARTERS = [
  {
    icon: Sparkles,
    title: 'Animador R15 / R6 + Keyframes',
    desc: 'Crea KeyframeSequences, poses, combos de espada o animaciones con TweenService.',
    prompt:
      'Actúa como Animador experto de Roblox Studio. Crea una animación de ataque con espada (KeyframeSequence R15 con 4 keyframes usando roblox_create_animation) y un LocalScript con Animator:LoadAnimation para reproducirla al hacer clic.',
  },
  {
    icon: Layers,
    title: 'Builder 3D: Construir Mapa / Edificio',
    desc: 'Construye estructuras 3D completas con materiales, luces e iluminación atmosférica.',
    prompt:
      'Actúa como Builder 3D experto de Roblox Studio. Usa roblox_build_structure para construir una torre medieval / templo con columnas, techo, antorchas Neon e iluminación atmosférica con roblox_configure_lighting.',
  },
  {
    icon: Swords,
    title: 'Sistema de Combate Completo',
    desc: 'Hitbox en servidor, combos, cooldowns, RemoteEvents seguros y validación Luau.',
    prompt:
      'Crea un sistema de combate cuerpo a cuerpo completo para Roblox Studio con 3 combos, validación en el servidor, cooldowns y efectos visuales en el cliente. Valida todos los scripts con roblox_validate_luau y créalos vía MCP.',
  },
  {
    icon: ImageIcon,
    title: 'Generar Imagen / Icono Roblox',
    desc: 'Crea iconos, espadas, monedas, escudos o logos sin API Key.',
    prompt:
      'Genera una imagen de icono épico para mi juego de Roblox con una espada legendaria de fuego.',
  },
];

function createEmptyChat() {
  return {
    id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'Nuevo juego Roblox',
    messages: [],
  };
}

function ToolCallCard({ tool }) {
  const [open, setOpen] = useState(false);
  const statusClass =
    tool.status === 'done' ? 'done' : tool.status === 'error' ? 'error' : '';

  return (
    <div className="tool-card">
      <button
        type="button"
        className="tool-card-header"
        onClick={() => setOpen((v) => !v)}
      >
        <div className="tool-card-left">
          <span className={`tool-status-dot ${statusClass}`} />
          <Wrench size={13} style={{ color: 'var(--accent)' }} />
          <span style={{ fontWeight: 600 }}>{tool.name}</span>
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            ({tool.serverName || 'MCP'})
          </span>
        </div>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {open && (
        <div className="tool-card-body">
          <div style={{ color: '#9c968b', marginBottom: 6 }}>
            Args: {JSON.stringify(tool.input || {}, null, 2)}
          </div>
          {tool.output && <div>Resultado: {tool.output}</div>}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [conversations, setConversations] = useState(() => {
    try {
      const saved = localStorage.getItem('bloxclaude_chats');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [createEmptyChat()];
  });

  const [activeId, setActiveId] = useState(() => conversations[0]?.id);

  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('bloxclaude_settings');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed.apiKey && parsed.provider !== 'custom') {
          return { ...parsed, provider: 'wandel', model: parsed.model || 'wandel-opus-9.8' };
        }
        return parsed;
      }
    } catch {
      // ignore
    }
    return {
      provider: 'wandel',
      model: 'wandel-opus-9.8',
      apiKey: '',
      baseUrl: '',
      theme: 'dark',
      systemPrompt: '',
    };
  });

  const [mcpServers, setMcpServers] = useState([]);
  const [skills, setSkills] = useState([]);
  const [showMcpModal, setShowMcpModal] = useState(false);
  const [showSkillsModal, setShowSkillsModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [artifact, setArtifact] = useState(null);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);

  const abortRef = useRef(null);
  const messagesEndRef = useRef(null);

  const activeChat =
    conversations.find((c) => c.id === activeId) || conversations[0];

  const connectedServers = mcpServers.filter((s) => s.status === 'connected');
  const totalTools = connectedServers.reduce(
    (sum, s) => sum + (s.tools?.length || 0),
    0
  );
  const activeSkillsCount = skills.filter((s) => s.enabled).length;
  const hasRobloxMcp = connectedServers.some((s) =>
    s.tools?.some((t) => t.name === 'roblox_create_script')
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme || 'dark');
    localStorage.setItem('bloxclaude_settings', JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem('bloxclaude_chats', JSON.stringify(conversations));
  }, [conversations]);

  useEffect(() => {
    refreshMcpServers();
    refreshSkills();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChat?.messages?.length, isStreaming]);

  async function refreshSkills() {
    try {
      const res = await fetch('/api/skills');
      if (res.ok) {
        const data = await res.json();
        setSkills(data.skills || []);
      }
    } catch {
      // ignore
    }
  }

  async function refreshMcpServers() {
    try {
      const res = await fetch('/api/mcp/servers');
      if (res.ok) {
        const data = await res.json();
        setMcpServers(data.servers || []);
      }
    } catch {
      // ignore initial fetch error
    }
  }

  function handleNewChat() {
    const fresh = createEmptyChat();
    setConversations((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setArtifact(null);
  }

  function handleDeleteChat(id) {
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== id);
      if (filtered.length === 0) {
        const fresh = createEmptyChat();
        setActiveId(fresh.id);
        return [fresh];
      }
      if (activeId === id) {
        setActiveId(filtered[0].id);
      }
      return filtered;
    });
  }

  function updateChatMessages(chatId, updater) {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== chatId) return c;
        const nextMsgs = updater(c.messages);
        const firstUser = nextMsgs.find((m) => m.role === 'user');
        const title =
          c.title === 'Nuevo juego Roblox' && firstUser
            ? firstUser.content.slice(0, 38) + (firstUser.content.length > 38 ? '…' : '')
            : c.title;
        return { ...c, title, messages: nextMsgs };
      })
    );
  }

  async function sendMessage(overrideText = null) {
    const text = (overrideText ?? input).trim();
    if (!text || isStreaming) return;

    const chatId = activeChat.id;
    const userMsg = { id: `u_${Date.now()}`, role: 'user', content: text };
    const assistantId = `a_${Date.now()}`;
    const assistantMsg = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tools: [],
      error: '',
    };

    const historyForApi = [
      ...activeChat.messages.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: text },
    ];

    updateChatMessages(chatId, (msgs) => [...msgs, userMsg, assistantMsg]);
    if (!overrideText) setInput('');
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyForApi,
          provider: settings.provider,
          model: settings.model,
          apiKey: settings.apiKey,
          baseUrl: settings.baseUrl,
          systemPrompt: settings.systemPrompt,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error('OFFLINE_FALLBACK');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const rawEvent of parts) {
          const lines = rawEvent.split('\n');
          let eventType = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event: ')) eventType = line.slice(7).trim();
            else if (line.startsWith('data: ')) dataStr += line.slice(6);
          }
          if (!dataStr) continue;
          const payload = JSON.parse(dataStr);

          if (eventType === 'text') {
            updateChatMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + (payload.delta || '') }
                  : m
              )
            );
          } else if (eventType === 'tool_start') {
            updateChatMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      tools: [
                        ...(m.tools || []),
                        { ...payload, status: 'running', output: '' },
                      ],
                    }
                  : m
              )
            );
          } else if (eventType === 'tool_result') {
            updateChatMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      tools: (m.tools || []).map((t) =>
                        t.id === payload.id
                          ? {
                              ...t,
                              status: payload.isError ? 'error' : 'done',
                              output: payload.output,
                            }
                          : t
                      ),
                    }
                  : m
              )
            );
          } else if (eventType === 'error') {
            updateChatMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantId ? { ...m, error: payload.message } : m
              )
            );
          }
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        // Run built-in client-side Wandel Opus 9.8 engine when backend is unreachable (Android APK / static)
        await runClientWandelEngine({
          text,
          model: settings.model,
          onTool: (tool) => {
            updateChatMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantId
                  ? { ...m, tools: [...(m.tools || []), tool] }
                  : m
              )
            );
          },
          onChunk: (delta) => {
            updateChatMessages(chatId, (msgs) =>
              msgs.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + delta } : m
              )
            );
          },
        });
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }

  function handleStop() {
    abortRef.current?.abort();
    setIsStreaming(false);
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  return (
    <div className="app-shell">
      <Sidebar
        conversations={conversations}
        activeId={activeChat?.id}
        onSelectChat={setActiveId}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onOpenMcp={() => setShowMcpModal(true)}
        onOpenSkills={() => setShowSkillsModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        connectedMcpCount={connectedServers.length}
        totalToolsCount={totalTools}
        activeSkillsCount={activeSkillsCount}
      />

      <main className="main-workspace">
        <section className="chat-column">
          <header className="topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="model-pill"
                onClick={() => setShowSettingsModal(true)}
              >
                <Sparkles size={13} style={{ color: 'var(--accent)' }} />
                <span>{settings.model}</span>
              </button>

              <button
                type="button"
                className="model-pill"
                onClick={() => setShowMcpModal(true)}
              >
                <Plug
                  size={13}
                  style={{
                    color: connectedServers.length > 0 ? 'var(--success)' : 'var(--text-muted)',
                  }}
                />
                <span>
                  {connectedServers.length > 0
                    ? `MCP: ${totalTools} herramientas`
                    : 'Conectar MCP'}
                </span>
              </button>
            </div>

            <div className="topbar-right">
              <button
                type="button"
                className="icon-btn"
                title="Cambiar tema"
                onClick={() =>
                  setSettings((s) => ({
                    ...s,
                    theme: s.theme === 'dark' ? 'light' : 'dark',
                  }))
                }
              >
                {settings.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Configuración"
                onClick={() => setShowSettingsModal(true)}
              >
                <Settings size={17} />
              </button>
            </div>
          </header>

          <div className="messages-scroll">
            {activeChat?.messages.length === 0 ? (
              <div className="welcome-screen">
                <div className="welcome-emblem">
                  <Gamepad2 size={26} />
                </div>
                <h1 className="welcome-title">¿Qué juego creamos hoy en Roblox?</h1>
                <p className="welcome-subtitle">
                  Soy <strong>BloxClaude</strong>, tu arquitecto de IA estilo Claude especializado
                  en <strong>Roblox Studio y Luau</strong>, conectado por{' '}
                  <strong>MCP</strong> para crear scripts, instancias y sistemas completos.
                </p>

                <div className="starter-grid">
                  {ROBLOX_STARTERS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.title}
                        type="button"
                        className="starter-card"
                        onClick={() => sendMessage(item.prompt)}
                      >
                        <div className="starter-card-title">
                          <Icon size={15} style={{ color: 'var(--accent)' }} />
                          <span>{item.title}</span>
                        </div>
                        <div className="starter-card-desc">{item.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="messages-inner">
                {activeChat.messages.map((msg) => (
                  <div key={msg.id} className={`msg-row ${msg.role}`}>
                    {msg.role === 'user' ? (
                      <div className="msg-user-bubble">{msg.content}</div>
                    ) : (
                      <div className="msg-assistant">
                        <div className="assistant-avatar">B</div>
                        <div className="assistant-body">
                          {msg.tools?.map((tool) => (
                            <ToolCallCard key={tool.id} tool={tool} />
                          ))}
                          {msg.content && (
                            <MarkdownMessage
                              content={msg.content}
                              onOpenArtifact={(art) => setArtifact(art)}
                            />
                          )}
                          {msg.error && (
                            <div className="error-banner" style={{ marginTop: 8 }}>
                              {msg.error}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          <div className="composer-area">
            <div className="composer-box">
              <textarea
                id="chat-input"
                className="composer-textarea"
                rows={1}
                placeholder="Describe la mecánica, script Luau o sistema de Roblox Studio que quieres crear..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <div className="composer-bottom">
                <div className="composer-hints">
                  <span>Enter para enviar • Shift+Enter nueva línea</span>
                </div>
                {isStreaming ? (
                  <button
                    type="button"
                    className="send-btn"
                    onClick={handleStop}
                    title="Detener"
                  >
                    <Square size={14} fill="currentColor" />
                  </button>
                ) : (
                  <button
                    type="button"
                    id="send-btn"
                    className="send-btn"
                    disabled={!input.trim()}
                    onClick={() => sendMessage()}
                    title="Enviar"
                  >
                    <ArrowUp size={17} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {artifact && (
          <ArtifactPanel
            artifact={artifact}
            onClose={() => setArtifact(null)}
            hasRobloxMcp={hasRobloxMcp}
          />
        )}
      </main>

      {showMcpModal && (
        <McpModal
          servers={mcpServers}
          onClose={() => setShowMcpModal(false)}
          onRefresh={refreshMcpServers}
        />
      )}

      {showSkillsModal && (
        <SkillsModal
          skills={skills}
          onClose={() => setShowSkillsModal(false)}
          onRefresh={refreshSkills}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          onSave={setSettings}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
    </div>
  );
}

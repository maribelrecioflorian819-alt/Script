import React from 'react';
import { Plus, MessageSquare, Trash2, Plug, Settings, Gamepad2, Sparkles } from 'lucide-react';

export default function Sidebar({
  conversations,
  activeId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onOpenMcp,
  onOpenSkills,
  onOpenSettings,
  connectedMcpCount,
  totalToolsCount,
  activeSkillsCount,
}) {
  return (
    <aside className="sidebar" id="app-sidebar">
      <div className="sidebar-header">
        <div className="brand">
          <div className="brand-mark">W</div>
          <span>BloxClaude</span>
        </div>
        <span
          style={{
            fontSize: '11px',
            color: 'var(--accent)',
            fontWeight: 600,
            background: 'var(--accent-soft)',
            padding: '2px 7px',
            borderRadius: '6px',
          }}
        >
          Opus 9.8
        </span>
      </div>

      <button type="button" className="btn-new-chat" id="new-chat-btn" onClick={onNewChat}>
        <Plus size={16} />
        <span>Nuevo proyecto / chat</span>
      </button>

      <div className="sidebar-section-label">Conversaciones</div>
      <div className="chat-list">
        {conversations.map((chat) => (
          <div
            key={chat.id}
            role="button"
            tabIndex={0}
            className={`chat-item ${chat.id === activeId ? 'active' : ''}`}
            onClick={() => onSelectChat(chat.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSelectChat(chat.id);
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
              <MessageSquare size={14} style={{ flexShrink: 0, opacity: 0.7 }} />
              <span className="chat-item-title">{chat.title || 'Nuevo juego'}</span>
            </div>
            {conversations.length > 1 && (
              <button
                type="button"
                className="chat-item-del"
                title="Eliminar chat"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteChat(chat.id);
                }}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="sidebar-footer">
        <button type="button" className="sidebar-action-btn" id="open-skills-btn" onClick={onOpenSkills}>
          <span className="sidebar-action-left">
            <Sparkles size={16} />
            <span>Skills IA</span>
          </span>
          <span className={`mcp-badge ${activeSkillsCount === 0 ? 'empty' : ''}`}>
            {activeSkillsCount}
          </span>
        </button>

        <button type="button" className="sidebar-action-btn" id="open-mcp-btn" onClick={onOpenMcp}>
          <span className="sidebar-action-left">
            <Plug size={16} />
            <span>Servidores MCP</span>
          </span>
          <span className={`mcp-badge ${totalToolsCount === 0 ? 'empty' : ''}`}>
            {connectedMcpCount > 0 ? `${totalToolsCount} tools` : '0'}
          </span>
        </button>

        <button
          type="button"
          className="sidebar-action-btn"
          id="open-settings-btn"
          onClick={onOpenSettings}
        >
          <span className="sidebar-action-left">
            <Settings size={16} />
            <span>Configuración IA</span>
          </span>
          <Gamepad2 size={14} style={{ opacity: 0.6 }} />
        </button>
      </div>
    </aside>
  );
}

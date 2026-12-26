import React, { useState } from 'react';
import {
  X,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  Eye,
  EyeOff,
  Download,
  CheckCircle2,
  AlertCircle,
  KeyRound,
} from 'lucide-react';

export default function McpModal({ servers, onClose, onRefresh }) {
  const [showForm, setShowForm] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    transport: 'http',
    url: '',
    token: '',
    command: '',
    args: '',
  });

  async function handleSaveServer(e) {
    e.preventDefault();
    setError('');
    setBusyId('saving');
    try {
      const res = await fetch('/api/mcp/servers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar');
      setForm({ name: '', transport: 'http', url: '', token: '', command: '', args: '' });
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConnect(id) {
    setBusyId(id);
    setError('');
    try {
      const res = await fetch(`/api/mcp/servers/${id}/connect`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo conectar');
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDisconnect(id) {
    setBusyId(id);
    try {
      await fetch(`/api/mcp/servers/${id}/disconnect`, { method: 'POST' });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id) {
    setBusyId(id);
    try {
      await fetch(`/api/mcp/servers/${id}`, { method: 'DELETE' });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" id="mcp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Plug size={20} style={{ color: 'var(--accent)' }} />
            <h2 className="modal-title">Servidores MCP y Tokens</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Conecta servidores MCP de <strong>Roblox Studio</strong> u otras herramientas. Si tu
          servidor MCP requiere autenticación, ingresa su <strong>Token (Bearer)</strong> al
          agregarlo.
        </p>

        {error && <div className="error-banner">{error}</div>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowForm((v) => !v)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={15} />
            <span>{showForm ? 'Cancelar' : 'Agregar servidor MCP'}</span>
          </button>

          <a
            href="/api/roblox-plugin"
            download="BloxClaudeBridge.luau"
            className="btn-secondary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              textDecoration: 'none',
            }}
          >
            <Download size={14} />
            <span>Descargar Plugin Roblox Studio (.luau)</span>
          </a>
        </div>

        {showForm && (
          <form
            onSubmit={handleSaveServer}
            className="form-grid"
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-app)',
              border: '1px solid var(--border-strong)',
            }}
          >
            <div className="form-row">
              <div className="field">
                <label>Nombre del servidor</label>
                <input
                  required
                  placeholder="Ej. Roblox Studio Remoto"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Tipo de transporte</label>
                <select
                  value={form.transport}
                  onChange={(e) => setForm({ ...form, transport: e.target.value })}
                >
                  <option value="http">HTTP / Streamable (URL + Token)</option>
                  <option value="sse">SSE (Server-Sent Events + Token)</option>
                  <option value="stdio">Stdio (Comando local)</option>
                </select>
              </div>
            </div>

            {form.transport !== 'stdio' ? (
              <>
                <div className="field">
                  <label>URL del Servidor MCP</label>
                  <input
                    required
                    type="url"
                    placeholder="https://tu-servidor-mcp.com/mcp o http://localhost:3002/mcp"
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <KeyRound size={13} />
                    <span>Token del Servidor MCP (opcional si el servidor lo requiere)</span>
                  </label>
                  <div className="token-input-wrap">
                    <input
                      type={showToken ? 'text' : 'password'}
                      placeholder="Bearer token / API token del servidor MCP"
                      value={form.token}
                      onChange={(e) => setForm({ ...form, token: e.target.value })}
                    />
                    <button
                      type="button"
                      className="token-toggle"
                      onClick={() => setShowToken((v) => !v)}
                    >
                      {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="form-row">
                  <div className="field">
                    <label>Comando</label>
                    <input
                      required
                      placeholder="npx o node"
                      value={form.command}
                      onChange={(e) => setForm({ ...form, command: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>Argumentos</label>
                    <input
                      placeholder="-y roblox-studio-mcp"
                      value={form.args}
                      onChange={(e) => setForm({ ...form, args: e.target.value })}
                    />
                  </div>
                </div>
                <div className="field">
                  <label>Token MCP (opcional, se pasa como MCP_TOKEN)</label>
                  <div className="token-input-wrap">
                    <input
                      type={showToken ? 'text' : 'password'}
                      placeholder="Token opcional para el proceso local"
                      value={form.token}
                      onChange={(e) => setForm({ ...form, token: e.target.value })}
                    />
                    <button
                      type="button"
                      className="token-toggle"
                      onClick={() => setShowToken((v) => !v)}
                    >
                      {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="submit" className="btn-primary" disabled={busyId === 'saving'}>
                {busyId === 'saving' ? 'Conectando...' : 'Guardar y Conectar'}
              </button>
            </div>
          </form>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {servers.map((srv) => {
            const isConnected = srv.status === 'connected';
            const isError = srv.status === 'error';
            return (
              <div key={srv.id} className="server-item">
                <div className="server-item-top">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{srv.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {srv.transport.toUpperCase()} •{' '}
                      {srv.transport === 'stdio'
                        ? `${srv.command} ${(srv.args || []).join(' ')}`
                        : srv.url}
                      {srv.hasToken ? ' • 🔐 Token configurado' : ''}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      className="server-status"
                      style={{
                        color: isConnected
                          ? 'var(--success)'
                          : isError
                          ? 'var(--danger)'
                          : 'var(--text-muted)',
                      }}
                    >
                      {isConnected ? (
                        <CheckCircle2 size={14} />
                      ) : (
                        <AlertCircle size={14} />
                      )}
                      {isConnected
                        ? `Conectado (${srv.tools?.length || 0} tools)`
                        : isError
                        ? 'Error'
                        : 'Desconectado'}
                    </span>

                    {isConnected ? (
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busyId === srv.id}
                        onClick={() => handleDisconnect(srv.id)}
                      >
                        Desconectar
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busyId === srv.id}
                        onClick={() => handleConnect(srv.id)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <RefreshCw size={12} />
                        Conectar
                      </button>
                    )}

                    {!srv.builtin && (
                      <button
                        type="button"
                        className="icon-btn"
                        title="Eliminar servidor"
                        onClick={() => handleDelete(srv.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {srv.error && (
                  <div style={{ fontSize: 12, color: 'var(--danger)' }}>{srv.error}</div>
                )}

                {srv.tools?.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 2 }}>
                    {srv.tools.map((t) => (
                      <span
                        key={t.name}
                        title={t.description}
                        style={{
                          fontSize: 11,
                          fontFamily: 'var(--font-mono)',
                          padding: '2px 7px',
                          borderRadius: 5,
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {t.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

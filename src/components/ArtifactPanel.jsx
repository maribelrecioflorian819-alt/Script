import React, { useState } from 'react';
import { X, Copy, Check, Download, Send, Code2 } from 'lucide-react';

export default function ArtifactPanel({ artifact, onClose, hasRobloxMcp }) {
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendStatus, setSendStatus] = useState('');
  const [targetParent, setTargetParent] = useState('ServerScriptService');
  const [scriptName, setScriptName] = useState(artifact?.title || 'GeneratedScript');

  if (!artifact) return null;

  function handleCopy() {
    navigator.clipboard.writeText(artifact.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function handleDownload() {
    const blob = new Blob([artifact.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(scriptName || 'script').replace(/[^a-zA-Z0-9_-]/g, '_')}.luau`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSendToRoblox() {
    setSending(true);
    setSendStatus('');
    try {
      const scriptType =
        targetParent.includes('StarterPlayer') || targetParent.includes('StarterGui')
          ? 'LocalScript'
          : targetParent.includes('ReplicatedStorage')
          ? 'ModuleScript'
          : 'Script';

      const res = await fetch('/api/mcp/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolName: 'roblox_create_script',
          args: {
            parentPath: targetParent,
            name: scriptName || 'GeneratedScript',
            scriptType,
            source: artifact.code,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al enviar a Roblox Studio');
      setSendStatus(`✅ Enviado a ${targetParent}/${scriptName}`);
    } catch (err) {
      setSendStatus(`❌ ${err.message}`);
    } finally {
      setSending(false);
    }
  }

  return (
    <aside className="artifact-panel" id="artifact-panel">
      <div className="artifact-header">
        <div className="artifact-title">
          <Code2 size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span>{artifact.title || 'Script Luau'}</span>
        </div>

        <div className="artifact-actions">
          <button type="button" className="artifact-btn" onClick={handleCopy}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
          <button type="button" className="artifact-btn" onClick={handleDownload}>
            <Download size={13} />
            <span>.luau</span>
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar artefacto">
            <X size={16} />
          </button>
        </div>
      </div>

      {hasRobloxMcp && (
        <div
          style={{
            padding: '10px 14px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <input
            value={scriptName}
            onChange={(e) => setScriptName(e.target.value)}
            placeholder="Nombre del Script"
            style={{
              padding: '5px 8px',
              borderRadius: 6,
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-app)',
              color: 'var(--text-primary)',
              fontSize: 12,
              width: 130,
            }}
          />
          <select
            value={targetParent}
            onChange={(e) => setTargetParent(e.target.value)}
            style={{
              padding: '5px 8px',
              borderRadius: 6,
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-app)',
              color: 'var(--text-primary)',
              fontSize: 12,
              flex: 1,
              minWidth: 140,
            }}
          >
            <option value="ServerScriptService">ServerScriptService (Script)</option>
            <option value="ReplicatedStorage/Modules">ReplicatedStorage/Modules (ModuleScript)</option>
            <option value="StarterPlayer/StarterPlayerScripts">
              StarterPlayerScripts (LocalScript)
            </option>
            <option value="StarterGui">StarterGui (LocalScript)</option>
          </select>
          <button
            type="button"
            className="artifact-btn accent"
            disabled={sending}
            onClick={handleSendToRoblox}
          >
            <Send size={12} />
            <span>{sending ? 'Enviando...' : 'Enviar a Roblox'}</span>
          </button>
          {sendStatus && (
            <div style={{ width: '100%', fontSize: 12, color: 'var(--text-secondary)' }}>
              {sendStatus}
            </div>
          )}
        </div>
      )}

      <pre className="artifact-editor">
        <code>{artifact.code}</code>
      </pre>
    </aside>
  );
}

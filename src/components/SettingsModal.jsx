import React, { useState } from 'react';
import { X, Eye, EyeOff, Sparkles } from 'lucide-react';

const PROVIDER_MODELS = {
  wandel: [
    { id: 'wandel-opus-9.8', label: 'Wandel Opus 9.8 (Motor Propio • Sin API Key)' },
    { id: 'wandel-flash-4.5', label: 'Wandel Flash 4.5 (Ultra Rápido • Sin API Key)' },
  ],
  anthropic: [
    { id: 'wandel-opus-9.8', label: 'Wandel Opus 9.8 (Vía Anthropic)' },
    { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4' },
    { id: 'claude-3-7-sonnet-20250219', label: 'Claude 3.7 Sonnet' },
    { id: 'claude-3-5-haiku-20241022', label: 'Claude 3.5 Haiku (Rápido)' },
  ],
  openai: [
    { id: 'wandel-opus-9.8', label: 'Wandel Opus 9.8 (Vía OpenAI)' },
    { id: 'gpt-4o', label: 'GPT-4o' },
    { id: 'gpt-4.1', label: 'GPT-4.1' },
    { id: 'o3-mini', label: 'o3-mini' },
  ],
  custom: [],
};

export default function SettingsModal({ settings, onSave, onClose }) {
  const [form, setForm] = useState(settings);
  const [showKey, setShowKey] = useState(false);

  function handleProviderChange(provider) {
    const defaultModel =
      provider === 'wandel' || provider === 'anthropic' || provider === 'openai'
        ? 'wandel-opus-9.8'
        : form.model;
    setForm({ ...form, provider, model: defaultModel });
  }

  function handleSubmit(e) {
    e.preventDefault();
    onSave(form);
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" id="settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sparkles size={20} style={{ color: 'var(--accent)' }} />
            <h2 className="modal-title">Configuración de IA y Estilo</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form-grid">
          <div className="form-row">
            <div className="field">
              <label>Proveedor de IA</label>
              <select
                value={form.provider}
                onChange={(e) => handleProviderChange(e.target.value)}
              >
                <option value="wandel">Wandel AI (Motor Propio — Sin API Key)</option>
                <option value="anthropic">Anthropic (Claude)</option>
                <option value="openai">OpenAI</option>
                <option value="custom">Personalizado (OpenRouter / Ollama / Groq)</option>
              </select>
            </div>

            <div className="field">
              <label>Tema visual</label>
              <select
                value={form.theme}
                onChange={(e) => setForm({ ...form, theme: e.target.value })}
              >
                <option value="dark">Oscuro (Claude Charcoal)</option>
                <option value="light">Claro (Claude Parchment)</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label>Modelo</label>
            {PROVIDER_MODELS[form.provider]?.length > 0 ? (
              <select
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
              >
                {PROVIDER_MODELS[form.provider].map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                placeholder="Ej. anthropic/claude-3.7-sonnet o llama3.3"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
              />
            )}
          </div>

          {form.provider === 'custom' && (
            <div className="field">
              <label>Base URL (Compatible con OpenAI)</label>
              <input
                placeholder="https://openrouter.ai/api/v1 o http://localhost:11434/v1"
                value={form.baseUrl}
                onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
              />
            </div>
          )}

          <div className="field">
            <label>API Key del Proveedor</label>
            <div className="token-input-wrap">
              <input
                type={showKey ? 'text' : 'password'}
                placeholder={
                  form.provider === 'anthropic'
                    ? 'sk-ant-...'
                    : 'sk-... (opcional si ya está en .env)'
                }
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              />
              <button
                type="button"
                className="token-toggle"
                onClick={() => setShowKey((v) => !v)}
              >
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div className="field">
            <label>System Prompt (Enfocado en Roblox Studio)</label>
            <textarea
              rows={4}
              placeholder="Deja vacío para usar el prompt experto en Roblox Studio por defecto..."
              value={form.systemPrompt}
              onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn-primary">
              Guardar cambios
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

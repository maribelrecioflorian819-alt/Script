import React, { useState } from 'react';
import { X, Plus, Trash2, Sparkles, CheckCircle2, Circle } from 'lucide-react';

export default function SkillsModal({ skills, onClose, onRefresh }) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', instructions: '' });
  const [busy, setBusy] = useState(false);

  async function handleAdd(e) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      await fetch('/api/skills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      setForm({ name: '', description: '', instructions: '' });
      setShowForm(false);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(id) {
    await fetch(`/api/skills/${id}/toggle`, { method: 'POST' });
    await onRefresh();
  }

  async function handleDelete(id) {
    await fetch(`/api/skills/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" id="skills-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sparkles size={20} style={{ color: 'var(--accent)' }} />
            <h2 className="modal-title">Skills de Wandel Opus 9.8</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Activa o crea <strong>Skills personalizadas</strong> para enseñarle a la IA reglas de tu
          juego en Roblox Studio (estilo visual, sistema de combate, convenciones Luau, etc.).
        </p>

        <div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowForm((v) => !v)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={15} />
            <span>{showForm ? 'Cancelar' : 'Nueva Skill'}</span>
          </button>
        </div>

        {showForm && (
          <form
            onSubmit={handleAdd}
            className="form-grid"
            style={{
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-app)',
              border: '1px solid var(--border-strong)',
            }}
          >
            <div className="field">
              <label>Nombre de la Skill</label>
              <input
                required
                placeholder="Ej. Sistema de Mascotas / Pet Simulator"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Descripción corta</label>
              <input
                placeholder="Ej. Reglas para inventario de mascotas y huevos"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Instrucciones de la Skill</label>
              <textarea
                required
                rows={3}
                placeholder="Ej. Usa ModuleScripts en ReplicatedStorage/Pets y valida eclosiones en el servidor..."
                value={form.instructions}
                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'Guardando...' : 'Guardar Skill'}
              </button>
            </div>
          </form>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {skills.map((skill) => (
            <div key={skill.id} className="server-item">
              <div className="server-item-top">
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', flex: 1 }}
                  onClick={() => handleToggle(skill.id)}
                >
                  {skill.enabled ? (
                    <CheckCircle2 size={18} style={{ color: 'var(--success)', flexShrink: 0 }} />
                  ) : (
                    <Circle size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  )}
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{skill.name}</div>
                    {skill.description && (
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {skill.description}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  className="icon-btn"
                  title="Eliminar skill"
                  onClick={() => handleDelete(skill.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              {skill.instructions && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', paddingLeft: 28 }}>
                  {skill.instructions}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

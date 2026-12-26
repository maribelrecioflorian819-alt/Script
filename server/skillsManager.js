import fs from 'node:fs/promises';
import path from 'node:path';

const SKILLS_FILE = path.resolve(process.cwd(), 'data', 'skills.json');

const DEFAULT_SKILLS = [
  {
    id: 'skill-luau-strict',
    name: 'Luau Strict & Anti-Exploit',
    description: 'Usa --!strict, task.wait/task.spawn y valida todos los RemoteEvents en el servidor.',
    instructions:
      'Aplica siempre --!strict, valida distancias, cooldowns y permisos en ServerScriptService, y usa task.wait/task.spawn.',
    enabled: true,
  },
  {
    id: 'skill-animator-r15',
    name: 'Animador Pro R15 / R6',
    description: 'Especializado en KeyframeSequence, Motor6D, TweenService y curvas Cubic/Bounce.',
    instructions:
      'Cuando se pidan animaciones, genera KeyframeSequence con múltiples Keyframes fluidos y un LocalScript con Animator:LoadAnimation.',
    enabled: true,
  },
  {
    id: 'skill-builder-lowpoly',
    name: 'Builder 3D & Iluminación',
    description: 'Construye estructuras detalladas con SmoothPlastic, Neon, materiales PBR y Atmosphere.',
    instructions:
      'Al construir estructuras, combina múltiples partes con proporciones exactas, colores armónicos y configura Lighting + Atmosphere.',
    enabled: true,
  },
];

class SkillsManager {
  constructor() {
    this.skills = [];
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;
    await fs.mkdir(path.dirname(SKILLS_FILE), { recursive: true });
    try {
      const raw = await fs.readFile(SKILLS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        this.skills = parsed;
      } else {
        this.skills = DEFAULT_SKILLS;
        await this.save();
      }
    } catch {
      this.skills = DEFAULT_SKILLS;
      await this.save();
    }
    this.initialized = true;
  }

  async save() {
    await fs.mkdir(path.dirname(SKILLS_FILE), { recursive: true });
    await fs.writeFile(SKILLS_FILE, JSON.stringify(this.skills, null, 2), 'utf-8');
  }

  list() {
    return this.skills;
  }

  getActive() {
    return this.skills.filter((s) => s.enabled);
  }

  async addOrUpdate(input) {
    const id =
      input.id ||
      `skill-${(input.name || 'custom').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const idx = this.skills.findIndex((s) => s.id === id);
    const skill = {
      id,
      name: input.name || 'Nueva Skill',
      description: input.description || '',
      instructions: input.instructions || '',
      enabled: input.enabled !== false,
    };
    if (idx >= 0) this.skills[idx] = skill;
    else this.skills.push(skill);
    await this.save();
    return skill;
  }

  async toggle(id) {
    const s = this.skills.find((x) => x.id === id);
    if (!s) throw new Error('Skill no encontrada');
    s.enabled = !s.enabled;
    await this.save();
    return s;
  }

  async remove(id) {
    this.skills = this.skills.filter((s) => s.id !== id);
    await this.save();
  }
}

export const skillsManager = new SkillsManager();

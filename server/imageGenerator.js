import fs from 'node:fs/promises';
import path from 'node:path';

const IMAGES_DIR = path.resolve(process.cwd(), 'data', 'generated-images');

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function detectTheme(prompt) {
  const p = prompt.toLowerCase();
  if (/espada|sword|combate|guerrero|knight|arma/.test(p)) return 'sword';
  if (/moneda|coin|dinero|tycoon|oro|gold|shop|tienda/.test(p)) return 'coin';
  if (/escudo|shield|defensa|armadura/.test(p)) return 'shield';
  if (/portal|magia|galaxia|espacio|sci-fi|neon/.test(p)) return 'portal';
  if (/obby|parkour|salto|trofeo|corona/.test(p)) return 'trophy';
  return 'emblem';
}

export async function generateGameImage(prompt, titleOverride = '') {
  await fs.mkdir(IMAGES_DIR, { recursive: true });
  const theme = detectTheme(prompt);
  const title = escapeXml(
    (titleOverride || prompt.slice(0, 28) || 'BloxClaude Asset').trim()
  );

  const palettes = {
    sword: { bg1: '#1a1512', bg2: '#3d1e14', accent: '#d97757', glow: '#f4a261' },
    coin: { bg1: '#1a160c', bg2: '#3d2e0b', accent: '#f6c445', glow: '#ffe082' },
    shield: { bg1: '#0f1722', bg2: '#1b2e4b', accent: '#4ea8de', glow: '#90e0ef' },
    portal: { bg1: '#110f1d', bg2: '#1e1b3a', accent: '#00d2ff', glow: '#72efdd' },
    trophy: { bg1: '#181410', bg2: '#352618', accent: '#e76f51', glow: '#f4a261' },
    emblem: { bg1: '#191816', bg2: '#2c2620', accent: '#d97757', glow: '#f2cc8f' },
  };

  const pal = palettes[theme];

  let iconSvg = '';
  if (theme === 'sword') {
    iconSvg = `
      <g transform="translate(256,230) rotate(-35)">
        <rect x="-12" y="-130" width="24" height="175" rx="6" fill="url(#metal)" stroke="#fff" stroke-opacity="0.35" stroke-width="2"/>
        <polygon points="-12,-130 0,-165 12,-130" fill="#ffffff"/>
        <rect x="-46" y="42" width="92" height="18" rx="6" fill="${pal.accent}"/>
        <rect x="-10" y="60" width="20" height="52" rx="4" fill="#5c3a21"/>
        <circle cx="0" cy="118" r="14" fill="${pal.glow}"/>
      </g>`;
  } else if (theme === 'coin') {
    iconSvg = `
      <g transform="translate(256,235)">
        <circle r="118" fill="${pal.accent}" stroke="${pal.glow}" stroke-width="10"/>
        <circle r="92" fill="none" stroke="#8a6200" stroke-width="4" stroke-dasharray="10 6"/>
        <text x="0" y="28" text-anchor="middle" font-family="Georgia, serif" font-weight="bold" font-size="110" fill="#523800">R$</text>
      </g>`;
  } else if (theme === 'shield') {
    iconSvg = `
      <g transform="translate(256,235)">
        <path d="M0,-125 L105,-85 L95,35 C85,95 40,128 0,142 C-40,128 -85,95 -95,35 L-105,-85 Z"
              fill="${pal.accent}" fill-opacity="0.25" stroke="${pal.glow}" stroke-width="8"/>
        <path d="M0,-90 L70,-62 L64,22 C56,64 26,88 0,98 C-26,88 -56,64 -64,22 L-70,-62 Z"
              fill="${pal.accent}" fill-opacity="0.55"/>
      </g>`;
  } else if (theme === 'portal') {
    iconSvg = `
      <g transform="translate(256,235)">
        <circle r="122" fill="none" stroke="${pal.accent}" stroke-width="10" stroke-dasharray="28 12"/>
        <circle r="90" fill="none" stroke="${pal.glow}" stroke-width="6" stroke-dasharray="14 10"/>
        <circle r="56" fill="${pal.accent}" fill-opacity="0.35"/>
      </g>`;
  } else {
    iconSvg = `
      <g transform="translate(256,235)">
        <polygon points="0,-120 105,-40 65,95 -65,95 -105,-40" fill="${pal.accent}" fill-opacity="0.28" stroke="${pal.glow}" stroke-width="6"/>
        <text x="0" y="24" text-anchor="middle" font-family="Georgia, serif" font-weight="bold" font-size="96" fill="#fff">W</text>
      </g>`;
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="${pal.bg2}"/>
      <stop offset="100%" stop-color="${pal.bg1}"/>
    </radialGradient>
    <linearGradient id="metal" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#b8c0c8"/>
      <stop offset="50%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#8b95a1"/>
    </linearGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="14" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>
  <rect width="512" height="512" rx="44" fill="url(#bg)"/>
  <rect x="14" y="14" width="484" height="484" rx="34" fill="none" stroke="${pal.accent}" stroke-opacity="0.35" stroke-width="3"/>
  <g filter="url(#glow)">
    ${iconSvg}
  </g>
  <rect x="46" y="406" width="420" height="58" rx="14" fill="#000000" fill-opacity="0.55" stroke="${pal.accent}" stroke-opacity="0.5"/>
  <text x="256" y="443" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="700" font-size="22" fill="#f5f2eb">${title}</text>
</svg>`;

  const filename = `wandel_img_${Date.now()}.svg`;
  const filePath = path.join(IMAGES_DIR, filename);
  await fs.writeFile(filePath, svg, 'utf-8');

  return {
    filename,
    url: `/api/images/${filename}`,
    theme,
    title,
    svg,
  };
}

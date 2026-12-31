import * as simpleIcons from 'simple-icons';

export const FONT_SANS = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
export const FONT_MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatNumber(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 'Unavailable';
  return value.toLocaleString('en-US');
}

export function formatShortDate(isoDate) {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

const SIMPLE_ICON_MAP = {
  html5: simpleIcons.siHtml5,
  cplusplus: simpleIcons.siCplusplus,
  nextdotjs: simpleIcons.siNextdotjs,
  sqlite: simpleIcons.siSqlite,
  css: simpleIcons.siCss,
  javascript: simpleIcons.siJavascript,
  typescript: simpleIcons.siTypescript,
  react: simpleIcons.siReact,
  nodedotjs: simpleIcons.siNodedotjs,
  python: simpleIcons.siPython,
  firebase: simpleIcons.siFirebase,
  git: simpleIcons.siGit,
  github: simpleIcons.siGithub,
  instagram: simpleIcons.siInstagram,
  gmail: simpleIcons.siGmail,
  fastapi: simpleIcons.siFastapi,
  tailwindcss: simpleIcons.siTailwindcss,
  vercel: simpleIcons.siVercel,
  supabase: simpleIcons.siSupabase,
  openapiinitiative: simpleIcons.siOpenapiinitiative,
};

// Crisp 24x24 paths for icons absent from current simple-icons or representing concepts cleanly.
const CUSTOM_ICONS = {
  firestore: {
    title: 'Firestore',
    hex: 'FFCA28',
    path: 'M12 2L3 6.5l9 4.5 9-4.5L12 2zm-9 8.5l9 4.5 9-4.5v2.8l-9 4.5-9-4.5v-2.8zm0 5.2l9 4.5 9-4.5v2.8L12 23l-9-4.5v-2.8z',
  },
  restapi: {
    title: 'REST APIs',
    hex: '3B82F6',
    path: 'M7.5 7l-4.5 5 4.5 5 1.4-1.4L5.8 12l3.1-3.6L7.5 7zm9 0l-1.4 1.4 3.1 3.6-3.1 3.6 1.4 1.4 4.5-5-4.5-5zM13.5 5l-3 14h-1.8l3-14h1.8z',
  },
  linkedin: {
    title: 'LinkedIn',
    hex: '0A66C2',
    path: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
  },
};

export function getTechIcon(key) {
  const k = String(key || '').toLowerCase();
  if (SIMPLE_ICON_MAP[k]) {
    const icon = SIMPLE_ICON_MAP[k];
    return { title: icon.title, hex: icon.hex, path: icon.path };
  }
  if (CUSTOM_ICONS[k]) {
    return CUSTOM_ICONS[k];
  }
  return CUSTOM_ICONS.restapi;
}

export function renderIconSvg({ iconKey, x, y, size = 18, color }) {
  const icon = getTechIcon(iconKey);
  const scale = size / 24;
  const fill = color || `#${icon.hex}`;
  return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})"><path fill="${fill}" d="${icon.path}"/></g>`;
}

/**
 * Generates decorative contribution-square clusters with subtle staggered pulse.
 */
export function renderPixelAccentCluster({
  x,
  y,
  cols = 5,
  rows = 3,
  cell = 6,
  gap = 3,
  palette,
  seedOffset = 0,
}) {
  const rects = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = (r * cols + c + seedOffset) % (palette.length + 2);
      if (idx >= palette.length) continue;
      const px = x + c * (cell + gap);
      const py = y + r * (cell + gap);
      const delay = ((c + r) * 0.35).toFixed(2);
      const cls = (c + r + seedOffset) % 3 === 0 ? ' class="px-twinkle"' : '';
      const style = cls ? ` style="animation-delay:${delay}s"` : '';
      rects.push(`<rect${cls} x="${px}" y="${py}" width="${cell}" height="${cell}" rx="1.2" fill="${palette[idx]}"${style}/>`);
    }
  }
  return rects.join('');
}

export function wrapSvg({
  width,
  height,
  title,
  ariaLabel,
  theme,
  extraCss = '',
  body,
}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(ariaLabel)}">
  <title>${escapeXml(title)}</title>
  <style>
    .sans { font-family: ${FONT_SANS}; }
    .mono { font-family: ${FONT_MONO}; }
    .px-twinkle { animation: pxTwinkle 3.6s ease-in-out infinite; }
    @keyframes pxTwinkle {
      0%, 100% { opacity: 0.45; }
      50% { opacity: 1; }
    }
    ${extraCss}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  </style>
  <rect width="${width}" height="${height}" rx="14" fill="${theme.bg}"/>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="13.5" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>
  ${body}
</svg>`;
}

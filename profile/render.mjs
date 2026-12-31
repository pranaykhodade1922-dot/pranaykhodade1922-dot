import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NAME_GLYPHS,
  buildPortraitData,
  getPortraitAnimationCss,
  renderAnimatedPortraitGroup,
  renderStandalonePortraitSvg,
} from './portrait.mjs';
import {
  escapeXml,
  formatNumber,
  formatShortDate,
  getTechIcon,
  renderIconSvg,
  renderPixelAccentCluster,
  wrapSvg,
} from './svg-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function wrapTextLines(text, maxCharsPerLine, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  // Append remainder with ellipsis if truncated
  const consumedWords = lines.join(' ').split(/\s+/).filter(Boolean).length;
  if (consumedWords < words.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = last.length > maxCharsPerLine - 3 ? `${last.slice(0, maxCharsPerLine - 3)}...` : `${last}...`;
  }
  return lines;
}

export function renderHeaderSvg({ config, portrait, theme, themeName, stage = 'live' }) {
  const width = 880;
  const height = 336;
  const { identity } = config;
  const isDark = themeName === 'dark';
  const t = typeof stage === 'number' ? stage : null;

  const portraitBlock = renderAnimatedPortraitGroup({
    portrait,
    x: 26,
    y: 30,
    size: 276,
    maskId: `hero-mask-${themeName}-${stage}`,
    clipId: `hero-clip-${themeName}-${stage}`,
    stage,
  });

  // Subtle decorative contribution pixels in top-right corner
  const matrixCols = 8;
  const matrixRows = 3;
  const matrixCells = [];
  for (let r = 0; r < matrixRows; r++) {
    for (let c = 0; c < matrixCols; c++) {
      const mx = 768 + c * 11;
      const my = 32 + r * 11;
      const active = (r * 7 + c * 3) % 5 !== 0;
      const color = active ? theme.blues[(r + c) % theme.blues.length] : theme.pixelEmpty;
      const delay = ((c * 0.2 + r * 0.25) % 2.4).toFixed(2);
      const cls = active && (r + c) % 2 === 0 ? ' class="px-twinkle"' : '';
      const style = cls ? ` style="animation-delay:${delay}s"` : '';
      matrixCells.push(`<rect${cls} x="${mx}" y="${my}" width="8" height="8" rx="1.6" fill="${color}"${style}/>`);
    }
  }

  // Synchronized PRANAY KHODADE pixel-construction + vector settle (3-4 seconds: 0.9s -> 4.7s)
  const nameBaseX = 330;
  const nameBaseY = 114;
  const NAME_VECTORS = [
    [-38, -26], [42, -24], [-34, 28], [36, 26],
    [0, -36], [0, 36], [-48, 0], [48, 0],
    [-26, -32], [28, -32], [-28, 32], [28, 32],
  ];
  const letterFlyStart = (li) => 0.85 + li * 0.21; // 0.85s .. 3.37s
  const letterTextStart = (li) => 1.85 + li * 0.21; // 1.85s .. 4.37s

  // Initial scattered blue & white particles around the name area (0.2s -> 1.4s)
  const nameInitParticles = Array.from({ length: 14 }, (_, i) => {
    const ix = nameBaseX + 14 + ((i * 29) % 380);
    const iy = nameBaseY - 30 + ((i * 17) % 38);
    const col = i % 3 === 0 ? (isDark ? '#F8FAFC' : '#1E3A8A') : i % 2 === 0 ? '#60A5FA' : '#3B82F6';
    const del = (0.15 + i * 0.05).toFixed(2);
    if (stage === 'live') {
      return `<rect class="n-init" x="${ix}" y="${iy}" width="3.5" height="3.5" rx="0.8" fill="${col}" style="animation-delay:${del}s"/>`;
    }
    const ip = (t - Number.parseFloat(del)) / 1.3;
    if (ip < 0 || ip >= 1) return '';
    const op = ip < 0.25 ? ip / 0.25 : ip < 0.7 ? 0.85 : 0.85 * (1 - (ip - 0.7) / 0.3);
    return `<rect x="${ix}" y="${iy}" width="3.5" height="3.5" rx="0.8" fill="${col}" fill-opacity="${op.toFixed(2)}"/>`;
  }).join('');

  // Every letter of PRANAY KHODADE assembled from sampled 3.2x3.2px square pixels
  const namePixelRects = (portrait.namePixels || [])
    .map((p, idx) => {
      const x = (nameBaseX + p.lx).toFixed(1);
      const y = (nameBaseY + p.ly).toFixed(1);
      const vecIdx = idx % NAME_VECTORS.length;
      const [dx, dy] = NAME_VECTORS[vecIdx];
      const li = p.letterIdx;
      const isWhite = (idx + li) % 4 === 0;
      const col = isWhite ? (isDark ? '#F8FAFC' : '#0F172A') : idx % 2 === 0 ? '#60A5FA' : '#3B82F6';

      if (stage === 'live') {
        return `<rect class="np-fly nv${vecIdx} nd${li}" x="${x}" y="${y}" width="3.2" height="3.2" rx="0.7" fill="${col}"/>`;
      }
      const flyDelay = letterFlyStart(li);
      const fp = (t - flyDelay) / 1.45;
      if (fp < 0 || fp >= 1) return '';
      const moveP = Math.min(1, fp / 0.56);
      const eased = 1 - Math.pow(1 - moveP, 3);
      const cx = Number.parseFloat(x) + dx * (1 - eased);
      const cy = Number.parseFloat(y) + dy * (1 - eased);
      const op = fp < 0.16 ? fp / 0.16 : fp < 0.68 ? 0.95 : 0.95 * (1 - (fp - 0.68) / 0.32);
      return `<rect x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="3.2" height="3.2" rx="0.7" fill="${col}" fill-opacity="${op.toFixed(2)}"/>`;
    })
    .join('');

  // Crisp final vector letters settling in staggered sequence right as pixel assembly completes
  let nonSpaceIdx = -1;
  const nameLetters = NAME_GLYPHS.map((g) => {
    if (g.ch === ' ') return '';
    nonSpaceIdx += 1;
    const li = nonSpaceIdx;
    const x = nameBaseX + g.dx;
    const delay = letterTextStart(li);
    const fill = g.accent ? (isDark ? '#FFFFFF' : '#0F172A') : theme.text;
    const filterAttr = g.accent ? ' filter="url(#edge-blue)"' : '';

    if (stage === 'live') {
      return `<text class="name-char" x="${x}" y="${nameBaseY}" fill="${fill}" font-size="38" font-weight="800" font-family="'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"${filterAttr} style="animation-delay:${delay.toFixed(2)}s">${g.ch}</text>`;
    }
    const p = Math.max(0, Math.min(1, (t - delay) / 0.42));
    if (p <= 0.01) return '';
    return `<text x="${x}" y="${nameBaseY}" fill="${fill}" fill-opacity="${p.toFixed(2)}" font-size="38" font-weight="800" font-family="'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"${p > 0.85 ? filterAttr : ''}>${g.ch}</text>`;
  }).join('');

  // Subtle blue light sweep across the completed text (4.75s -> 5.75s)
  let nameSweep = '';
  if (stage === 'live') {
    nameSweep = `
      <g clip-path="url(#name-band-clip)">
        <rect class="name-sweep" x="280" y="74" width="68" height="50" fill="url(#blue-sweep)"/>
      </g>
    `;
  } else if (t !== null && t >= 4.75 && t <= 5.75) {
    const sp = (t - 4.75) / 1.0;
    const sx = 280 + sp * 480;
    const sOp = Math.sin(sp * Math.PI) * 0.9;
    nameSweep = `
      <g clip-path="url(#name-band-clip)">
        <rect x="${sx.toFixed(1)}" y="74" width="68" height="50" fill="url(#blue-sweep)" fill-opacity="${sOp.toFixed(2)}"/>
      </g>
    `;
  }

  const nameCssRules =
    stage === 'live'
      ? [
          ...NAME_VECTORS.map(([dx, dy], i) => `.nv${i}{--ndx:${dx}px;--ndy:${dy}px}`),
          ...Array.from({ length: 13 }, (_, li) => `.nd${li}{animation-delay:${letterFlyStart(li).toFixed(2)}s}`),
        ].join('')
      : '';

  const ghIconColor = theme.text;
  const liIconColor = '#0A66C2';

  const body = `
    <defs>
      <linearGradient id="blue-sweep" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#3B82F6" stop-opacity="0"/>
        <stop offset="50%" stop-color="#60A5FA" stop-opacity="0.5"/>
        <stop offset="100%" stop-color="#3B82F6" stop-opacity="0"/>
      </linearGradient>
      <clipPath id="name-band-clip">
        <rect x="328" y="72" width="440" height="54"/>
      </clipPath>
      <filter id="edge-blue" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="0" dy="0" stdDeviation="1.4" flood-color="#3B82F6" flood-opacity="0.55"/>
      </filter>
    </defs>

    <!-- LEFT: Large Animated Natural-Color Portrait -->
    ${portraitBlock}

    <!-- RIGHT: Developer Identity & Links -->
    <g transform="translate(330, 32)">
      <rect width="224" height="26" rx="6" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
      <rect class="px-twinkle" x="10" y="9" width="8" height="8" rx="1.6" fill="${theme.primary}"/>
      <text x="26" y="17" fill="${theme.bright}" font-size="11" font-weight="600" class="mono">@${escapeXml(identity.username)}</text>
    </g>

    <g>${matrixCells.join('')}</g>

    <!-- Pixel-Constructed Name: PRANAY KHODADE -->
    <g>${nameInitParticles}</g>
    <g>${nameLetters}</g>
    <g>${namePixelRects}</g>
    ${nameSweep}
    <rect x="330" y="126" width="128" height="3" rx="1.5" fill="${theme.primary}" class="accent-bar"/>
    <rect x="464" y="126" width="14" height="3" rx="1.5" fill="${theme.bright}" class="px-twinkle"/>
    <rect x="484" y="126" width="5" height="3" rx="1.5" fill="${theme.bright}" class="px-twinkle" style="animation-delay:0.5s"/>

    <!-- Degree & Role Lines -->
    <text x="330" y="156" fill="${theme.bright}" font-size="14.5" font-weight="700" class="sans">${escapeXml(identity.degree)}</text>
    <text x="330" y="178" fill="${theme.muted}" font-size="13" font-weight="500" class="sans">${escapeXml(identity.role)}</text>

    <!-- Terminal Focus Panel -->
    <rect x="330" y="190" width="524" height="66" rx="10" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
    <rect x="330" y="190" width="4" height="66" rx="2" fill="${theme.primary}"/>
    <text x="348" y="211" fill="${theme.muted}" font-size="10" font-weight="600" letter-spacing="0.9" class="mono">TERMINAL // CURRENT FOCUS</text>
    <text x="348" y="231" fill="${theme.bright}" font-size="12.5" font-weight="700" class="mono">&gt; focus: SDE + AI Engineering</text>
    <text x="348" y="247" fill="${theme.text}" font-size="12.5" font-weight="600" class="mono">&gt; status: Open to internships</text>

    <!-- GitHub & LinkedIn Links -->
    <g transform="translate(330, 268)">
      <rect width="268" height="38" rx="9" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
      ${renderIconSvg({ iconKey: 'github', x: 12, y: 10, size: 18, color: ghIconColor })}
      <text x="38" y="23" fill="${theme.text}" font-size="11.5" font-weight="600" class="mono">github.com/pranaykhodade1922-dot</text>
    </g>
    <g transform="translate(610, 268)">
      <rect width="244" height="38" rx="9" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
      ${renderIconSvg({ iconKey: 'linkedin', x: 12, y: 10, size: 18, color: liIconColor })}
      <text x="38" y="23" fill="${theme.text}" font-size="11.5" font-weight="600" class="mono">linkedin.com/in/pranay-khodade</text>
    </g>
  `;

  return wrapSvg({
    width,
    height,
    title: `${identity.displayName} — Developer Profile Header (${themeName})`,
    ariaLabel: `${identity.displayName}, ${identity.degree}, ${identity.role}. ${identity.tagline}`,
    theme,
    extraCss:
      stage === 'live'
        ? `
      ${getPortraitAnimationCss()}
      ${nameCssRules}
      .n-init { opacity: 0; transform-box: fill-box; transform-origin: center; animation: nInitDrift 1.3s ease-out both; }
      .np-fly { opacity: 0; transform-box: fill-box; transform-origin: center; animation: namePixAssemble 1.45s cubic-bezier(0.16, 1, 0.3, 1) both; }
      .name-char { opacity: 1; animation: letterSettle 0.42s ease-out both; }
      .name-sweep { opacity: 0; animation: blueSweep 1.0s ease-in-out 4.75s both; }
      .accent-bar { animation: barPulse 4.2s ease-in-out 5.4s infinite; }
      @keyframes nInitDrift {
        0% { opacity: 0; transform: scale(0.6); }
        30% { opacity: 0.9; transform: scale(1); }
        100% { opacity: 0; }
      }
      @keyframes namePixAssemble {
        0% { opacity: 0; transform: translate(var(--ndx), var(--ndy)) scale(0.7); }
        18% { opacity: 0.95; }
        56% { opacity: 0.98; transform: translate(0px, 0px) scale(1); }
        76% { opacity: 0.85; transform: translate(0px, 0px) scale(1); }
        100% { opacity: 0; transform: translate(0px, 0px) scale(1); }
      }
      @keyframes letterSettle {
        0% { opacity: 0; }
        100% { opacity: 1; }
      }
      @keyframes blueSweep {
        0% { opacity: 0; transform: translateX(0px); }
        25% { opacity: 0.95; }
        80% { opacity: 0.85; }
        100% { opacity: 0; transform: translateX(480px); }
      }
      @keyframes barPulse {
        0%, 100% { opacity: 0.78; }
        50% { opacity: 1; }
      }
      @media (prefers-reduced-motion: reduce) {
        .p-init, .p-fly, .p-accent, .n-init, .np-fly, .name-sweep { opacity: 0 !important; }
        .pm-t, .p-seal, .name-char { opacity: 1 !important; transform: none !important; }
        .p-outline { stroke-dashoffset: 0 !important; stroke-opacity: 0.88 !important; }
      }
    `
        : '',
    body,
  });
}

function renderAboutTimelineSvg({ config, theme, themeName }) {
  const width = 880;
  const height = 278;
  const { commits } = config;

  const rowStartY = 76;
  const rowStep = 40;
  const railX = 46;

  const commitRows = commits
    .map((c, idx) => {
      const y = rowStartY + idx * rowStep;
      const isLast = idx === commits.length - 1;
      const tagColor = isLast ? theme.bright : theme.primary;
      const nodeEl = isLast
        ? `<rect class="px-twinkle" x="${railX - 8}" y="${y - 10}" width="16" height="16" rx="4" fill="${theme.primary}" fill-opacity="0.24"/>
           <rect x="${railX - 5}" y="${y - 7}" width="10" height="10" rx="2.5" fill="${theme.bright}" stroke="${theme.card}" stroke-width="1.5"/>`
        : `<rect x="${railX - 5}" y="${y - 7}" width="10" height="10" rx="2.5" fill="${theme.primary}" stroke="${theme.card}" stroke-width="1.5"/>`;

      const tagWidth = c.tag.length * 7.4 + 22;
      const msgX = 148 + tagWidth + 14;

      return `
        ${nodeEl}
        <text x="68" y="${y + 2}" fill="${theme.subtle}" font-size="11.5" class="mono">${escapeXml(c.hash)}</text>
        <rect x="138" y="${y - 12}" width="${tagWidth}" height="20" rx="5" fill="${theme.primary}" fill-opacity="0.14" stroke="${tagColor}" stroke-opacity="0.45" stroke-width="0.9"/>
        <text x="${138 + tagWidth / 2}" y="${y + 2}" fill="${tagColor}" font-size="11" font-weight="700" text-anchor="middle" class="mono">[${escapeXml(c.tag)}]</text>
        <text x="${msgX}" y="${y + 2}" fill="${theme.text}" font-size="13.5" font-weight="500" class="sans">${escapeXml(c.message)}</text>
      `;
    })
    .join('');

  const railTop = rowStartY - 2;
  const railBottom = rowStartY + (commits.length - 1) * rowStep - 2;

  const body = `
    <!-- Terminal Header -->
    <rect x="1" y="1" width="${width - 2}" height="42" rx="13" fill="${theme.cardInner}"/>
    <rect x="1" y="30" width="${width - 2}" height="13" fill="${theme.cardInner}"/>
    <line x1="1" y1="43" x2="${width - 1}" y2="43" stroke="${theme.border}" stroke-width="1"/>
    <circle cx="24" cy="22" r="5" fill="#EF4444" fill-opacity="0.85"/>
    <circle cx="42" cy="22" r="5" fill="#F59E0B" fill-opacity="0.85"/>
    <circle cx="60" cy="22" r="5" fill="#10B981" fill-opacity="0.85"/>
    <text x="80" y="26" fill="${theme.muted}" font-size="11.5" font-weight="600" class="mono">pranay@github:~/profile — git log --oneline --graph</text>
    <rect x="780" y="11" width="76" height="22" rx="6" fill="${theme.primary}" fill-opacity="0.15" stroke="${theme.primary}" stroke-opacity="0.45"/>
    <rect x="790" y="19" width="6" height="6" rx="1.2" fill="${theme.bright}"/>
    <text x="802" y="26" fill="${theme.bright}" font-size="10.5" font-weight="700" class="mono">main</text>

    <!-- Commit Rail -->
    <line x1="${railX}" y1="${railTop}" x2="${railX}" y2="${railBottom}" stroke="${theme.borderAccent}" stroke-width="2" stroke-opacity="0.55"/>
    ${commitRows}
  `;

  return wrapSvg({
    width,
    height,
    title: `About Me — Git Commit Timeline (${themeName})`,
    ariaLabel: 'About Me Git Commit Timeline showing init, learn, build, contribute, and next milestones.',
    theme,
    body,
  });
}

function renderTechStackSvg({ config, theme, themeName }) {
  const width = 880;
  const height = 286;
  const { techStack } = config;

  const cols = 4;
  const tileW = 198;
  const tileH = 62;
  const gap = 14;
  const startX = 23;
  const startY = 62;

  const tiles = techStack
    .map((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * (tileW + gap);
      const y = startY + row * (tileH + gap);

      const iconMeta = getTechIcon(item.icon);
      // Ensure dark brand icons (like GitHub #181717) remain high contrast on dark card
      const useThemeText = item.icon === 'github' || item.icon === 'vercel';
      const iconColor = useThemeText ? theme.text : `#${iconMeta.hex}`;

      return `
        <g transform="translate(${x}, ${y})">
          <rect width="${tileW}" height="${tileH}" rx="10" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
          <rect x="12" y="13" width="36" height="36" rx="8" fill="${theme.card}" stroke="${theme.border}" stroke-width="0.9"/>
          ${renderIconSvg({ iconKey: item.icon, x: 20, y: 21, size: 20, color: iconColor })}
          <text x="58" y="29" fill="${theme.text}" font-size="13.5" font-weight="700" class="sans">${escapeXml(item.name)}</text>
          <text x="58" y="46" fill="${theme.muted}" font-size="10.5" font-weight="500" class="mono">${escapeXml(item.category)}</text>
          <rect x="${tileW - 14}" y="10" width="5" height="5" rx="1" fill="${theme.blues[(idx + 2) % theme.blues.length]}"/>
        </g>
      `;
    })
    .join('');

  const body = `
    <text x="24" y="34" fill="${theme.text}" font-size="13" font-weight="700" letter-spacing="0.9" class="mono">TECH STACK // VERIFIED TOOLKIT</text>
    <text x="24" y="49" fill="${theme.muted}" font-size="11" class="sans">Core technologies used across repositories and shipped builds</text>
    ${renderPixelAccentCluster({ x: 794, y: 20, cols: 5, rows: 3, cell: 6, gap: 3, palette: theme.blues, seedOffset: 1 })}
    ${tiles}
  `;

  return wrapSvg({
    width,
    height,
    title: `Technology Stack (${themeName})`,
    ariaLabel: `Technology stack: ${techStack.map((t) => t.name).join(', ')}`,
    theme,
    body,
  });
}

function renderGitHubStatsSvg({ data, theme, themeName }) {
  const width = 880;
  const height = 240;
  const stats = data.stats || {};

  const contribSub =
    data.source === 'graphql' ? 'All-time GitHub activity' : 'Last 12 months (public)';

  const items = [
    { label: 'Total Contributions', value: formatNumber(stats.totalContributions), sub: contribSub },
    { label: 'Public Repositories', value: formatNumber(stats.publicRepos), sub: 'Active GitHub repos' },
    { label: 'Followers', value: formatNumber(stats.followers), sub: 'Community reach' },
    { label: 'Pull Requests', value: formatNumber(stats.pullRequests), sub: 'Authored PRs' },
    { label: 'Issues', value: formatNumber(stats.issues), sub: 'Authored issues' },
    { label: 'Stars Earned', value: formatNumber(stats.stars), sub: 'Across public repos' },
  ];

  const cols = 3;
  const cardW = 268;
  const cardH = 74;
  const gap = 14;
  const startX = 24;
  const startY = 64;

  const cards = items
    .map((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * (cardW + gap);
      const y = startY + row * (cardH + gap);
      const isUnavailable = item.value === 'Unavailable';
      const valColor = isUnavailable ? theme.muted : theme.text;
      const valSize = isUnavailable ? 15 : 23;

      return `
        <g transform="translate(${x}, ${y})">
          <rect width="${cardW}" height="${cardH}" rx="10" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
          <rect x="0" y="14" width="3.5" height="46" rx="1.75" fill="${theme.blues[(idx + 2) % theme.blues.length]}"/>
          <text x="16" y="24" fill="${theme.muted}" font-size="11" font-weight="600" class="sans">${escapeXml(item.label)}</text>
          <text x="16" y="50" fill="${valColor}" font-size="${valSize}" font-weight="800" class="mono">${escapeXml(item.value)}</text>
          <text x="16" y="64" fill="${theme.subtle}" font-size="9.5" class="mono">${escapeXml(item.sub)}</text>
          ${renderPixelAccentCluster({
            x: cardW - 40,
            y: 18,
            cols: 3,
            rows: 3,
            cell: 6,
            gap: 3,
            palette: theme.blues,
            seedOffset: idx * 2,
          })}
        </g>
      `;
    })
    .join('');

  const staleFields = Array.isArray(data.staleFields) ? data.staleFields : [];
  const statsStale = staleFields.some((f) => f.startsWith('stats.'));
  const statsFreshDate = (data.lastFreshAt?.stats || data.fetchedAt || '').slice(0, 10) || 'Unknown';
  const syncLabel = statsStale ? `STALE · CACHED ${statsFreshDate}` : `SYNC: ${statsFreshDate}`;
  const syncColor = statsStale ? '#F59E0B' : theme.bright;
  const statsSubText = statsStale
    ? `Preserved cached metrics from ${statsFreshDate} (API temporarily unavailable)`
    : `Authentic metrics fetched via GitHub API (${data.source || 'api'})`;

  const body = `
    <text x="24" y="34" fill="${theme.text}" font-size="13" font-weight="700" letter-spacing="0.9" class="mono">GITHUB STATISTICS // LIVE API SNAPSHOT</text>
    <text x="24" y="49" fill="${theme.muted}" font-size="11" class="sans">${escapeXml(statsSubText)}</text>
    <text x="856" y="34" fill="${syncColor}" font-size="10.5" font-weight="600" text-anchor="end" class="mono">${escapeXml(syncLabel)}</text>
    ${cards}
  `;

  return wrapSvg({
    width,
    height,
    title: `GitHub Statistics (${themeName})`,
    ariaLabel: items.map((i) => `${i.label}: ${i.value}`).join(', '),
    theme,
    body,
  });
}

function renderLanguagesSvg({ data, theme, themeName }) {
  const width = 880;
  const height = 236;
  const languages = data.languages?.languages || [];

  // Map top languages across a smooth monotonic blue gradient
  const blueScale = themeName === 'dark'
    ? ['#60A5FA', '#3B82F6', '#2563EB', '#1D4ED8', '#1E40AF', '#93C5FD']
    : ['#1D4ED8', '#2563EB', '#3B82F6', '#60A5FA', '#93C5FD', '#1E3A8A'];

  const squareColors = [];
  if (languages.length > 0) {
    languages.forEach((lang, idx) => {
      const color = blueScale[idx % blueScale.length];
      for (let s = 0; s < lang.squares; s++) {
        squareColors.push(color);
      }
    });
  }
  while (squareColors.length < 100) {
    squareColors.push(theme.pixelEmpty);
  }

  // 20 columns x 5 rows = 100 squares
  const cols = 20;
  const rows = 5;
  const cell = 18;
  const gap = 5;
  const gridStartX = 24;
  const gridStartY = 76;

  const gridSquares = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const sx = gridStartX + c * (cell + gap);
      const sy = gridStartY + r * (cell + gap);
      const fill = squareColors[idx] || theme.pixelEmpty;
      gridSquares.push(`<rect x="${sx}" y="${sy}" width="${cell}" height="${cell}" rx="3.5" fill="${fill}"/>`);
    }
  }

  let legendContent = '';
  if (languages.length === 0) {
    legendContent = `
      <rect x="510" y="76" width="346" height="110" rx="10" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
      <text x="530" y="124" fill="${theme.text}" font-size="13" font-weight="700" class="sans">Language breakdown unavailable</text>
      <text x="530" y="146" fill="${theme.muted}" font-size="11" class="sans">GitHub API rate limit reached without token.</text>
      <text x="530" y="164" fill="${theme.bright}" font-size="10.5" class="mono">Run with GITHUB_TOKEN or via Actions.</text>
    `;
  } else {
    const legendRows = languages
      .map((lang, idx) => {
        const ly = 75 + idx * 23;
        const color = blueScale[idx % blueScale.length];
        return `
          <g transform="translate(514, ${ly})">
            <rect x="0" y="2" width="12" height="12" rx="2.5" fill="${color}"/>
            <text x="22" y="12" fill="${theme.text}" font-size="12.5" font-weight="600" class="sans">${escapeXml(lang.name)}</text>
            <text x="275" y="12" fill="${theme.bright}" font-size="12" font-weight="700" text-anchor="end" class="mono">${lang.percent.toFixed(1)}%</text>
            <text x="336" y="12" fill="${theme.muted}" font-size="10.5" text-anchor="end" class="mono">${lang.squares}/100</text>
          </g>
        `;
      })
      .join('');
    legendContent = `
      <rect x="500" y="64" width="356" height="154" rx="10" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
      ${legendRows}
    `;
  }

  const langStale = Array.isArray(data.staleFields) && data.staleFields.includes('languages');
  const langFreshDate = (data.lastFreshAt?.languages || data.fetchedAt || '').slice(0, 10) || 'Unknown';
  const langStatusBadge = langStale
    ? `<text x="856" y="34" fill="#F59E0B" font-size="10.5" font-weight="600" text-anchor="end" class="mono">STALE · CACHED ${escapeXml(langFreshDate)}</text>`
    : '';

  const body = `
    <text x="24" y="34" fill="${theme.text}" font-size="13" font-weight="700" letter-spacing="0.9" class="mono">PROGRAMMING LANGUAGES // 100-SQUARE MATRIX</text>
    <text x="24" y="49" fill="${theme.muted}" font-size="11" class="sans">Proportional byte distribution across owned non-fork public repositories (1 square = 1%)</text>
    ${langStatusBadge}
    ${gridSquares.join('')}
    <text x="24" y="206" fill="${theme.subtle}" font-size="10" class="mono">100 SQUARES = 100% CODEBASE BYTES</text>
    ${legendContent}
  `;

  return wrapSvg({
    width,
    height,
    title: `Programming Languages 100-Square Distribution (${themeName})`,
    ariaLabel:
      languages.length > 0
        ? `Languages: ${languages.map((l) => `${l.name} ${l.percent}%`).join(', ')}`
        : 'Programming language statistics unavailable',
    theme,
    body,
  });
}

function renderStreakSvg({ data, theme, themeName }) {
  const width = 880;
  const height = 236;
  const contrib = data.contributions || {};
  const weeks = contrib.recentWeeks || [];

  // Mini 18-week x 7-day heatmap on left
  const cell = 15;
  const gap = 4;
  const mapX = 24;
  const mapY = 74;

  let maxDaily = 1;
  for (const w of weeks) {
    for (const d of w) {
      if (d.count > maxDaily) maxDaily = d.count;
    }
  }

  const levelColor = (count) => {
    if (!count || count <= 0) return theme.pixelEmpty;
    const ratio = count / maxDaily;
    if (ratio <= 0.25) return theme.blues[1];
    if (ratio <= 0.5) return theme.blues[2];
    if (ratio <= 0.75) return theme.blues[3];
    return theme.blues[4];
  };

  const heatmapCells = [];
  if (weeks.length > 0) {
    weeks.forEach((week, wi) => {
      week.forEach((day, di) => {
        const cx = mapX + wi * (cell + gap);
        const cy = mapY + di * (cell + gap);
        heatmapCells.push(`<rect x="${cx}" y="${cy}" width="${cell}" height="${cell}" rx="3" fill="${levelColor(day.count)}"/>`);
      });
    });
  } else {
    for (let wi = 0; wi < 18; wi++) {
      for (let di = 0; di < 7; di++) {
        const cx = mapX + wi * (cell + gap);
        const cy = mapY + di * (cell + gap);
        heatmapCells.push(`<rect x="${cx}" y="${cy}" width="${cell}" height="${cell}" rx="3" fill="${theme.pixelEmpty}"/>`);
      }
    }
  }

  const currDays = contrib.currentStreak?.days;
  const currStr = typeof currDays === 'number' ? `${currDays} day${currDays === 1 ? '' : 's'}` : 'Unavailable';
  const currRange =
    typeof currDays === 'number'
      ? currDays > 0
        ? `${formatShortDate(contrib.currentStreak.start)} – ${formatShortDate(contrib.currentStreak.end)}`
        : 'No streak active today'
      : 'Data unavailable';

  const longDays = contrib.longestStreak?.days;
  const longStr = typeof longDays === 'number' ? `${longDays} day${longDays === 1 ? '' : 's'}` : 'Unavailable';
  const longRange =
    typeof longDays === 'number' && contrib.longestStreak?.start
      ? `${formatShortDate(contrib.longestStreak.start)} – ${formatShortDate(contrib.longestStreak.end)}`
      : 'Data unavailable';

  const activeText =
    typeof contrib.activeDays === 'number'
      ? `${contrib.activeDays} active days · ${formatNumber(contrib.totalInWindow)} contributions (last 12m)`
      : 'Contribution calendar unavailable';

  const contribStale = Array.isArray(data.staleFields) && data.staleFields.includes('contributions');
  const contribFreshDate = (data.lastFreshAt?.contributions || data.fetchedAt || '').slice(0, 10) || 'Unknown';
  const contribBadge = contribStale
    ? `<text x="856" y="34" fill="#F59E0B" font-size="10.5" font-weight="600" text-anchor="end" class="mono">STALE · CACHED ${escapeXml(contribFreshDate)}</text>`
    : '';

  const body = `
    <text x="24" y="34" fill="${theme.text}" font-size="13" font-weight="700" letter-spacing="0.9" class="mono">CONTRIBUTION STREAK // ACTIVITY MATRIX</text>
    <text x="24" y="49" fill="${theme.muted}" font-size="11" class="sans">${escapeXml(activeText)}</text>
    ${contribBadge}

    <!-- Left: 18-Week Activity Grid -->
    <g>${heatmapCells.join('')}</g>
    <text x="24" y="218" fill="${theme.subtle}" font-size="9.5" class="mono">RECENT 18 WEEKS</text>
    <text x="266" y="218" fill="${theme.subtle}" font-size="9.5" class="mono">Less</text>
    <rect x="296" y="209" width="10" height="10" rx="2" fill="${theme.pixelEmpty}"/>
    <rect x="310" y="209" width="10" height="10" rx="2" fill="${theme.blues[1]}"/>
    <rect x="324" y="209" width="10" height="10" rx="2" fill="${theme.blues[2]}"/>
    <rect x="338" y="209" width="10" height="10" rx="2" fill="${theme.blues[3]}"/>
    <rect x="352" y="209" width="10" height="10" rx="2" fill="${theme.blues[4]}"/>
    <text x="368" y="218" fill="${theme.subtle}" font-size="9.5" class="mono">More</text>

    <!-- Right: Current & Longest Streak Cards -->
    <g transform="translate(412, 74)">
      <rect width="214" height="136" rx="10" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
      <rect x="14" y="14" width="8" height="8" rx="2" fill="${theme.bright}" class="px-twinkle"/>
      <text x="28" y="22" fill="${theme.muted}" font-size="11" font-weight="700" class="mono">CURRENT STREAK</text>
      <text x="16" y="72" fill="${theme.text}" font-size="30" font-weight="800" class="mono">${escapeXml(currStr)}</text>
      <line x1="16" y1="92" x2="198" y2="92" stroke="${theme.border}" stroke-width="1"/>
      <text x="16" y="114" fill="${theme.bright}" font-size="10.5" font-weight="600" class="mono">${escapeXml(currRange)}</text>
    </g>

    <g transform="translate(642, 74)">
      <rect width="214" height="136" rx="10" fill="${theme.cardInner}" stroke="${theme.borderAccent}" stroke-opacity="0.55" stroke-width="1.2"/>
      <rect x="14" y="14" width="8" height="8" rx="2" fill="${theme.primary}"/>
      <text x="28" y="22" fill="${theme.muted}" font-size="11" font-weight="700" class="mono">LONGEST STREAK</text>
      <text x="16" y="72" fill="${theme.bright}" font-size="30" font-weight="800" class="mono">${escapeXml(longStr)}</text>
      <line x1="16" y1="92" x2="198" y2="92" stroke="${theme.border}" stroke-width="1"/>
      <text x="16" y="114" fill="${theme.muted}" font-size="10.5" font-weight="600" class="mono">${escapeXml(longRange)}</text>
    </g>
  `;

  return wrapSvg({
    width,
    height,
    title: `Contribution Streak (${themeName})`,
    ariaLabel: `Current streak: ${currStr}. Longest streak: ${longStr}.`,
    theme,
    body,
  });
}

function renderProjectCardSvg({ project, idx, theme, themeName }) {
  const width = 432;
  const height = 216;
  const descLines = wrapTextLines(project.description, 56, 3);

  const badgeW = project.badge.length * 6.6 + 20;

  let techX = 22;
  const techChips = project.tech
    .map((iconKey, tIdx) => {
      const label = project.techLabels[tIdx] || iconKey;
      const chipW = label.length * 6.5 + 34;
      const iconMeta = getTechIcon(iconKey);
      const iconColor = iconKey === 'github' || iconKey === 'vercel' ? theme.text : `#${iconMeta.hex}`;
      const el = `<g transform="translate(${techX}, 136)">
        <rect width="${chipW}" height="24" rx="6" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="0.9"/>
        ${renderIconSvg({ iconKey, x: 7, y: 5, size: 14, color: iconColor })}
        <text x="26" y="16" fill="${theme.text}" font-size="10.5" font-weight="600" class="sans">${escapeXml(label)}</text>
      </g>`;
      techX += chipW + 8;
      return el;
    })
    .join('');

  const body = `
    <!-- Top Accent & Pixel Motif -->
    <rect x="22" y="20" width="28" height="20" rx="5" fill="${theme.primary}" fill-opacity="0.16" stroke="${theme.primary}" stroke-opacity="0.5"/>
    <text x="36" y="34" fill="${theme.bright}" font-size="10.5" font-weight="700" text-anchor="middle" class="mono">${escapeXml(project.index)}</text>

    <rect x="58" y="20" width="${badgeW}" height="20" rx="5" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="0.9"/>
    <text x="${58 + badgeW / 2}" y="34" fill="${theme.muted}" font-size="10" font-weight="600" text-anchor="middle" class="mono">${escapeXml(project.badge)}</text>

    ${renderPixelAccentCluster({
      x: 368,
      y: 18,
      cols: 5,
      rows: 3,
      cell: 6,
      gap: 3,
      palette: theme.blues,
      seedOffset: idx * 3 + 1,
    })}

    <!-- Project Title & Description -->
    <text x="22" y="68" fill="${theme.text}" font-size="19" font-weight="800" class="sans">${escapeXml(project.name)}</text>
    ${descLines
      .map(
        (line, li) =>
          `<text x="22" y="${90 + li * 17}" fill="${theme.muted}" font-size="12" class="sans">${escapeXml(line)}</text>`
      )
      .join('')}

    <!-- Tech Icons Row -->
    ${techChips}

    <!-- Footer Link Bar -->
    <line x1="22" y1="174" x2="${width - 22}" y2="174" stroke="${theme.border}" stroke-width="0.9"/>
    <rect x="22" y="188" width="6" height="6" rx="1.2" fill="${theme.primary}"/>
    <text x="34" y="195" fill="${theme.bright}" font-size="11" font-weight="600" class="mono">${escapeXml(project.linkLabel)}</text>
    <text x="${width - 22}" y="195" fill="${theme.bright}" font-size="12" font-weight="700" text-anchor="end" class="mono">-&gt;</text>
  `;

  return wrapSvg({
    width,
    height,
    title: `${project.name} (${themeName})`,
    ariaLabel: `${project.name}: ${project.description}`,
    theme,
    body,
  });
}

function renderSocialCardSvg({ social, idx, theme, themeName }) {
  const width = 208;
  const height = 92;
  const iconMeta = getTechIcon(social.icon);
  const iconColor = social.icon === 'github' ? theme.text : `#${iconMeta.hex}`;

  const body = `
    <rect x="14" y="16" width="38" height="38" rx="9" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
    ${renderIconSvg({ iconKey: social.icon, x: 23, y: 25, size: 20, color: iconColor })}
    <text x="62" y="32" fill="${theme.text}" font-size="14" font-weight="700" class="sans">${escapeXml(social.name)}</text>
    <text x="62" y="49" fill="${theme.bright}" font-size="10" font-weight="600" class="mono">CONNECT -&gt;</text>
    <text x="14" y="76" fill="${theme.muted}" font-size="10.2" class="mono">${escapeXml(social.handle)}</text>
    ${renderPixelAccentCluster({
      x: 176,
      y: 14,
      cols: 2,
      rows: 2,
      cell: 6,
      gap: 3,
      palette: theme.blues,
      seedOffset: idx * 2,
    })}
  `;

  return wrapSvg({
    width,
    height,
    title: `${social.name} — ${social.handle} (${themeName})`,
    ariaLabel: `Connect on ${social.name}: ${social.handle}`,
    theme,
    body,
  });
}

function renderFooterSvg({ config, theme, themeName }) {
  const width = 880;
  const height = 128;

  const waveSquares = Array.from({ length: 16 }, (_, i) => {
    const sx = 638 + i * 13;
    const delay = (i * 0.14).toFixed(2);
    const fill = theme.blues[i % theme.blues.length];
    return `<rect class="px-twinkle" x="${sx}" y="94" width="9" height="9" rx="2" fill="${fill}" style="animation-delay:${delay}s"/>`;
  }).join('');

  const body = `
    <defs>
      <clipPath id="cmd-clip">
        <rect x="44" y="24" width="260" height="28" class="typing-rect"/>
      </clipPath>
    </defs>

    <!-- Terminal command line -->
    <rect x="24" y="18" width="832" height="44" rx="9" fill="${theme.cardInner}" stroke="${theme.border}" stroke-width="1"/>
    <text x="42" y="45" fill="${theme.primary}" font-size="14" font-weight="800" class="mono">$</text>
    <g clip-path="url(#cmd-clip)">
      <text x="60" y="45" fill="${theme.text}" font-size="14" font-weight="600" class="mono">git push origin main</text>
    </g>
    <rect x="240" y="31" width="8" height="17" rx="1.5" fill="${theme.bright}" class="cursor-blink"/>
    <text x="838" y="44" fill="${theme.subtle}" font-size="10.5" text-anchor="end" class="mono">BRANCH: main // READY</text>

    <!-- Closing message -->
    <text x="26" y="102" fill="${theme.muted}" font-size="13" font-weight="500" class="sans">Thanks for visiting my profile. Keep building.</text>
    ${waveSquares}
  `;

  return wrapSvg({
    width,
    height,
    title: `Terminal Footer (${themeName})`,
    ariaLabel: 'git push origin main. Thanks for visiting my profile. Keep building.',
    theme,
    extraCss: `
      .typing-rect { animation: typeReveal 3.6s steps(21, end) infinite; }
      .cursor-blink { animation: cursorBlink 1.1s step-end infinite; }
      @keyframes typeReveal {
        0% { width: 18px; }
        45%, 88% { width: 260px; }
        100% { width: 260px; }
      }
      @keyframes cursorBlink {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.15; }
      }
    `,
    body,
  });
}

export async function renderAllAssets() {
  const config = JSON.parse(await fs.readFile(path.join(ROOT_DIR, 'profile/config.json'), 'utf8'));
  let data;
  try {
    data = JSON.parse(await fs.readFile(path.join(ROOT_DIR, 'profile/data.json'), 'utf8'));
  } catch {
    data = {
      source: 'unavailable',
      fetchedAt: null,
      stats: {
        totalContributions: null,
        publicRepos: null,
        followers: null,
        pullRequests: null,
        issues: null,
        stars: null,
      },
      languages: { totalBytes: 0, languages: [] },
      contributions: {},
    };
  }

  const portrait = await buildPortraitData({
    rootDir: ROOT_DIR,
    sourcePhoto: config.portrait.sourcePhoto,
    webpPhoto: config.portrait.webpPhoto,
    gridSize: config.portrait.gridSize,
  });

  const assetsDir = path.join(ROOT_DIR, 'assets');
  await fs.mkdir(assetsDir, { recursive: true });

  const outputs = new Map();

  // Standalone animated natural-color portrait (canonical path + dark/light variants)
  outputs.set(
    'assets/pixel-portrait.svg',
    renderStandalonePortraitSvg({
      portrait,
      themeName: 'dark',
      theme: config.themes.dark,
    })
  );

  for (const themeName of ['dark', 'light']) {
    const theme = config.themes[themeName];
    outputs.set(
      `assets/pixel-portrait-${themeName}.svg`,
      renderStandalonePortraitSvg({
        portrait,
        themeName,
        theme,
      })
    );
    outputs.set(`assets/header-${themeName}.svg`, renderHeaderSvg({ config, portrait, theme, themeName }));
    outputs.set(`assets/about-timeline-${themeName}.svg`, renderAboutTimelineSvg({ config, theme, themeName }));
    outputs.set(`assets/tech-stack-${themeName}.svg`, renderTechStackSvg({ config, theme, themeName }));
    outputs.set(`assets/github-stats-${themeName}.svg`, renderGitHubStatsSvg({ data, theme, themeName }));
    outputs.set(`assets/languages-${themeName}.svg`, renderLanguagesSvg({ data, theme, themeName }));
    outputs.set(`assets/streak-${themeName}.svg`, renderStreakSvg({ data, theme, themeName }));
    outputs.set(`assets/footer-${themeName}.svg`, renderFooterSvg({ config, theme, themeName }));

    config.projects.forEach((project, idx) => {
      outputs.set(
        `assets/project-${project.slug}-${themeName}.svg`,
        renderProjectCardSvg({ project, idx, theme, themeName })
      );
    });

    config.socials.forEach((social, idx) => {
      outputs.set(
        `assets/social-${social.slug}-${themeName}.svg`,
        renderSocialCardSvg({ social, idx, theme, themeName })
      );
    });
  }

  for (const [relPath, content] of outputs.entries()) {
    await fs.writeFile(path.join(ROOT_DIR, relPath), content, 'utf8');
  }

  return Array.from(outputs.keys());
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = await renderAllAssets();
  console.log(`Rendered ${files.length} SVG assets successfully.`);
}

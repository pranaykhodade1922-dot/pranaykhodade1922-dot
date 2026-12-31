import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

export const NAME_GLYPHS = [
  { ch: 'P', dx: 0, accent: true },
  { ch: 'R', dx: 27 },
  { ch: 'A', dx: 55 },
  { ch: 'N', dx: 85 },
  { ch: 'A', dx: 117 },
  { ch: 'Y', dx: 146 },
  { ch: ' ', dx: 172 },
  { ch: 'K', dx: 187, accent: true },
  { ch: 'H', dx: 215 },
  { ch: 'O', dx: 247 },
  { ch: 'D', dx: 280 },
  { ch: 'A', dx: 311 },
  { ch: 'D', dx: 341 },
  { ch: 'E', dx: 372 },
];

/**
 * Rasterizes the PRANAY KHODADE glyph layout with sharp to extract a crisp
 * ~3.7px pixel bitmap mapped to each individual letter index (0..12).
 */
export async function buildNamePixelData() {
  const nonSpace = NAME_GLYPHS.filter((g) => g.ch !== ' ');
  const svgText = nonSpace
    .map(
      (g) =>
        `<text x="${g.dx + 4}" y="40" fill="#FFFFFF" font-size="38" font-weight="800" font-family="'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">${g.ch}</text>`
    )
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="52">${svgText}</svg>`;

  const step = 3.7;
  const cols = Math.floor(420 / step);
  const rows = Math.floor(52 / step);
  const { data } = await sharp(Buffer.from(svg))
    .resize(cols, rows, { kernel: sharp.kernel.lanczos3 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = data[(r * cols + c) * 4 + 3];
      if (a < 80) continue;
      const lx = c * step - 4;
      const ly = r * step - 40; // relative to name baseline y
      // Assign pixel to closest letter index (0..12)
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < nonSpace.length; i++) {
        const d = Math.abs(lx - (nonSpace[i].dx + 12));
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      pixels.push({ lx, ly, letterIdx: bestIdx });
    }
  }
  return pixels;
}

/**
 * Prepares the natural-color cropped portrait JPEG (~19 KB) plus a sampled 16x16
 * natural-color pixel grid (256 cells) from the high-resolution original photograph
 * so hundreds of real-colored pixels can visibly fly in and assemble the face.
 */
export async function buildPortraitData({ rootDir, sourcePhoto, webpPhoto, gridSize = 16 }) {
  const srcPath = path.resolve(rootDir, sourcePhoto);
  const webpPath = path.resolve(rootDir, webpPhoto);

  await fs.access(srcPath);

  if (path.resolve(srcPath) !== path.resolve(webpPath)) {
    await sharp(srcPath)
      .webp({ quality: 96, smartSubsample: false })
      .toFile(webpPath);
  }

  const meta = await sharp(webpPath).metadata();
  const w = meta.width || 1254;
  const h = meta.height || 1254;

  const cropSize = Math.round(Math.min(w, h) * 0.64);
  const left = Math.max(0, Math.min(w - cropSize, Math.round(w * 0.492 - cropSize / 2)));
  const top = Math.max(0, Math.min(h - cropSize, Math.round(h * 0.024)));

  const croppedPipeline = sharp(webpPath).extract({
    left,
    top,
    width: cropSize,
    height: cropSize,
  });

  const jpegBuf = await croppedPipeline
    .clone()
    .resize(276, 276, { kernel: sharp.kernel.lanczos3 })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();

  // Sample 24x24 natural RGB grid directly from the cropped original photograph
  const gridDim = Math.max(8, Math.min(32, Number(gridSize) || 16));
  const { data: gridRaw } = await croppedPipeline
    .clone()
    .resize(gridDim, gridDim, { kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const sampleGrid = [];
  for (let y = 0; y < gridDim; y++) {
    const row = [];
    for (let x = 0; x < gridDim; x++) {
      const idx = (y * gridDim + x) * 3;
      row.push(rgbToHex(gridRaw[idx], gridRaw[idx + 1], gridRaw[idx + 2]));
    }
    sampleGrid.push(row);
  }

  const namePixels = await buildNamePixelData();

  return {
    width: 276,
    height: 276,
    dataUri: `data:image/jpeg;base64,${jpegBuf.toString('base64')}`,
    byteLength: jpegBuf.length,
    gridDim,
    sampleGrid,
    namePixels,
  };
}

function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
      .join('')
  );
}

// 16 precomputed scatter directions so flying pixels enter from all angles without per-node inline styles
const SCATTER_VECTORS = [
  [-64, -46], [68, -42], [-58, 52], [62, 48],
  [0, -72], [0, 74], [-76, 0], [76, 0],
  [-44, -66], [46, -64], [-48, 66], [48, 62],
  [-72, -20], [72, -22], [-70, 24], [70, 26],
];

// 32 delay steps spanning 0.30s -> 4.35s for smooth 4-6 second portrait construction
const DELAY_COUNT = 32;
function delayTime(bucket) {
  return 0.3 + (bucket / (DELAY_COUNT - 1)) * 4.05;
}

/**
 * Generates CSS rules for 256 mask tiles, ~320 flying pixels, initial scattered particles,
 * seal transition, and post-completion subtle electric-blue glow.
 */
export function getPortraitAnimationCss() {
  const delayRules = Array.from({ length: DELAY_COUNT }, (_, i) => {
    const sec = delayTime(i).toFixed(2);
    return `.pd${i}{animation-delay:${sec}s}`;
  }).join('');

  const vecRules = SCATTER_VECTORS.map(
    ([dx, dy], i) => `.pv${i}{--dx:${dx}px;--dy:${dy}px}`
  ).join('');

  return `
    ${delayRules}
    ${vecRules}
    .p-init { opacity: 0; transform-box: fill-box; transform-origin: center; animation: pInitDrift 1.6s ease-out both; }
    .pm-t { opacity: 1; animation: pMaskOpen 0.55s cubic-bezier(0.22, 1, 0.36, 1) both; }
    .p-fly { opacity: 0; transform-box: fill-box; transform-origin: center; animation: pFlyLock 1.55s cubic-bezier(0.16, 1, 0.3, 1) both; }
    .p-accent { opacity: 0; transform-box: fill-box; transform-origin: center; animation: pAccentLock 1.25s cubic-bezier(0.16, 1, 0.3, 1) both; }
    .p-seal { opacity: 1; animation: pMaskSeal 5.2s ease-out both; }
    .p-outline { stroke-dasharray: 1160; stroke-dashoffset: 0; stroke-opacity: 0.88; animation: pOutlineDraw 1.2s ease-out 4.3s both, pOutlineGlow 4.5s ease-in-out 5.6s infinite; }
    .p-amb { opacity: 0.6; animation: pAmbFloat 4.2s ease-in-out 5.4s infinite; }
    @keyframes pInitDrift {
      0% { opacity: 0; transform: scale(0.6); }
      28% { opacity: 0.9; transform: scale(1); }
      75% { opacity: 0.65; }
      100% { opacity: 0; transform: translate(0px, 0px); }
    }
    @keyframes pMaskOpen {
      0% { opacity: 0; }
      100% { opacity: 1; }
    }
    @keyframes pFlyLock {
      0% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(0.75); }
      18% { opacity: 0.96; }
      62% { opacity: 0.95; transform: translate(0px, 0px) scale(1); }
      85% { opacity: 0.55; transform: translate(0px, 0px) scale(1); }
      100% { opacity: 0; transform: translate(0px, 0px) scale(1); }
    }
    @keyframes pAccentLock {
      0% { opacity: 0; transform: translate(var(--dx), var(--dy)); }
      25% { opacity: 0.9; }
      72% { opacity: 0.75; transform: translate(0px, 0px); }
      100% { opacity: 0; transform: translate(0px, 0px); }
    }
    @keyframes pMaskSeal {
      0%, 84% { opacity: 0; }
      100% { opacity: 1; }
    }
    @keyframes pOutlineDraw {
      0% { stroke-dashoffset: 1160; stroke-opacity: 0.15; }
      100% { stroke-dashoffset: 0; stroke-opacity: 0.9; }
    }
    @keyframes pOutlineGlow {
      0%, 100% { stroke-opacity: 0.65; }
      50% { stroke-opacity: 1; }
    }
    @keyframes pAmbFloat {
      0%, 100% { opacity: 0.35; transform: translateY(0px); }
      50% { opacity: 0.85; transform: translateY(-2.5px); }
    }
  `;
}

function buildPortraitLayers({ portrait, size, stage = 'live' }) {
  const n = portrait.gridDim; // configured portrait sampling grid
  const tileSize = size / n;
  const center = (n - 1) / 2;
  const maxDist = Math.hypot(center, center);
  const t = typeof stage === 'number' ? stage : null;

  const maskTiles = [];
  const flyingPixels = [];
  const accentPixels = [];

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const x = (c * tileSize).toFixed(1);
      const y = (r * tileSize).toFixed(1);
      const mw = (tileSize + 0.5).toFixed(1);

      // Organic radial + pseudo-random order so face features assemble smoothly over ~4.5s
      const dist = Math.hypot(c - center, r - center) / maxDist;
      const jitter = ((r * 29 + c * 43 + r * c * 7) % 19) / 19;
      const norm = Math.min(1, dist * 0.62 + jitter * 0.38);
      const bucket = Math.min(DELAY_COUNT - 1, Math.floor(norm * (DELAY_COUNT - 1)));
      const dSec = delayTime(bucket);
      const vecIdx = (r * 13 + c * 7) % SCATTER_VECTORS.length;
      const [dx, dy] = SCATTER_VECTORS[vecIdx];
      const color = portrait.sampleGrid[r][c];

      // Determine whether this cell sits near outer background/edges for subtle blue/white accents
      const isOuterRing = dist > 0.72;

      if (stage === 'live') {
        maskTiles.push(`<rect class="pm-t pd${bucket}" x="${x}" y="${y}" width="${mw}" height="${mw}"/>`);

        // ~320 real-colored flying pixels (checkerboard + central face concentration) assemble into the face
        const inFaceCore = c >= 5 && c <= 18 && r >= 4 && r <= 19;
        if (inFaceCore || (r + c) % 2 === 0) {
          const flyBucket = Math.max(0, bucket - 3);
          const pSize = (tileSize - 1.1).toFixed(1);
          flyingPixels.push(
            `<rect class="p-fly pv${vecIdx} pd${flyBucket}" x="${x}" y="${y}" width="${pSize}" height="${pSize}" rx="1.4" fill="${color}"/>`
          );
        }

        // Surrounding blue & white construction pixels near outer perimeter
        if (isOuterRing && (r * 3 + c) % 5 === 0) {
          const aColor = (r + c) % 3 === 0 ? '#F8FAFC' : (r + c) % 2 === 0 ? '#60A5FA' : '#3B82F6';
          accentPixels.push(
            `<rect class="p-accent pv${(vecIdx + 5) % SCATTER_VECTORS.length} pd${Math.max(0, bucket - 5)}" x="${x}" y="${y}" width="4.5" height="4.5" rx="1" fill="${aColor}"/>`
          );
        }
      } else if (t !== null) {
        // Exact deterministic snapshot at time t seconds
        const maskDelay = dSec;
        const maskProg = Math.max(0, Math.min(1, (t - maskDelay) / 0.55));
        if (maskProg > 0.01) {
          maskTiles.push(
            `<rect x="${x}" y="${y}" width="${mw}" height="${mw}" fill-opacity="${maskProg.toFixed(2)}"/>`
          );
        }

        const inFaceCore = c >= 5 && c <= 18 && r >= 4 && r <= 19;
        if (inFaceCore || (r + c) % 2 === 0) {
          const flyDelay = delayTime(Math.max(0, bucket - 3));
          const fp = (t - flyDelay) / 1.55;
          if (fp >= 0 && fp < 1) {
            const moveProg = Math.min(1, fp / 0.62);
            const eased = 1 - Math.pow(1 - moveProg, 3);
            const cx = Number.parseFloat(x) + dx * (1 - eased);
            const cy = Number.parseFloat(y) + dy * (1 - eased);
            const op = fp < 0.18 ? fp / 0.18 : fp < 0.62 ? 0.95 : fp < 0.85 ? 0.95 - ((fp - 0.62) / 0.23) * 0.4 : 0.55 * (1 - (fp - 0.85) / 0.15);
            const pSize = (tileSize - 1.1).toFixed(1);
            flyingPixels.push(
              `<rect x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="${pSize}" height="${pSize}" rx="1.4" fill="${color}" fill-opacity="${op.toFixed(2)}"/>`
            );
          }
        }

        if (isOuterRing && (r * 3 + c) % 5 === 0) {
          const aDelay = delayTime(Math.max(0, bucket - 5));
          const ap = (t - aDelay) / 1.25;
          if (ap >= 0 && ap < 1) {
            const [adx, ady] = SCATTER_VECTORS[(vecIdx + 5) % SCATTER_VECTORS.length];
            const moveP = Math.min(1, ap / 0.72);
            const eased = 1 - Math.pow(1 - moveP, 3);
            const ax = Number.parseFloat(x) + adx * (1 - eased);
            const ay = Number.parseFloat(y) + ady * (1 - eased);
            const aOp = ap < 0.25 ? ap / 0.25 : ap < 0.72 ? 0.8 : 0.75 * (1 - (ap - 0.72) / 0.28);
            const aColor = (r + c) % 3 === 0 ? '#F8FAFC' : (r + c) % 2 === 0 ? '#60A5FA' : '#3B82F6';
            accentPixels.push(
              `<rect x="${ax.toFixed(1)}" y="${ay.toFixed(1)}" width="4.5" height="4.5" rx="1" fill="${aColor}" fill-opacity="${aOp.toFixed(2)}"/>`
            );
          }
        }
      }
    }
  }

  // 16 initial scattered blue & white pixels visible right at t = 0.0s on the dark navy canvas
  const initSeeds = Array.from({ length: 16 }, (_, i) => {
    const px = Math.round(((i * 67 + 23) % (size - 24)) + 12);
    const py = Math.round(((i * 91 + 19) % (size - 24)) + 12);
    const col = i % 3 === 0 ? '#F8FAFC' : i % 2 === 0 ? '#60A5FA' : '#3B82F6';
    const sz = i % 4 === 0 ? 4.5 : 3.5;
    const del = (i * 0.04).toFixed(2);
    if (stage === 'live') {
      return `<rect class="p-init" x="${px}" y="${py}" width="${sz}" height="${sz}" rx="1" fill="${col}" style="animation-delay:${del}s"/>`;
    }
    const ip = (t - Number.parseFloat(del)) / 1.6;
    if (ip < 0 || ip >= 1) return '';
    const op = ip < 0.28 ? ip / 0.28 : ip < 0.75 ? 0.8 : 0.65 * (1 - (ip - 0.75) / 0.25);
    return `<rect x="${px}" y="${py}" width="${sz}" height="${sz}" rx="1" fill="${col}" fill-opacity="${op.toFixed(2)}"/>`;
  }).join('');

  // 8 subtle ambient perimeter pixels after assembly completes
  const ambientCoords = [
    [10, 10, '#60A5FA', '5.4s'],
    [size - 15, 10, '#3B82F6', '6.1s'],
    [10, size - 15, '#3B82F6', '6.8s'],
    [size - 15, size - 15, '#60A5FA', '7.5s'],
    [22, 12, '#F8FAFC', '5.8s'],
    [size - 27, 12, '#F8FAFC', '6.5s'],
    [12, 24, '#60A5FA', '7.1s'],
    [size - 17, size - 27, '#60A5FA', '7.8s'],
  ];
  const ambient = ambientCoords
    .map(([ax, ay, col, del]) => {
      if (stage === 'live') {
        return `<rect class="p-amb" x="${ax}" y="${ay}" width="4.5" height="4.5" rx="1" fill="${col}" style="animation-delay:${del}"/>`;
      }
      if (t !== null && t >= 5.0) {
        return `<rect x="${ax}" y="${ay}" width="4.5" height="4.5" rx="1" fill="${col}" fill-opacity="0.65"/>`;
      }
      return '';
    })
    .join('');

  const sealOpacity = t === null ? 1 : t >= 4.4 ? Math.min(1, (t - 4.4) / 0.8) : 0;
  const sealRect =
    stage === 'live'
      ? `<rect class="p-seal" x="0" y="0" width="${size}" height="${size}" fill="#FFFFFF"/>`
      : sealOpacity > 0.01
        ? `<rect x="0" y="0" width="${size}" height="${size}" fill="#FFFFFF" fill-opacity="${sealOpacity.toFixed(2)}"/>`
        : '';

  return {
    initSeeds,
    maskTiles: maskTiles.join(''),
    sealRect,
    flyingPixels: flyingPixels.join(''),
    accentPixels: accentPixels.join(''),
    ambient,
  };
}

/**
 * Renders the animated natural-color portrait group positioned at (x, y) with width/height = size.
 */
export function renderAnimatedPortraitGroup({
  portrait,
  x,
  y,
  size = 276,
  maskId = 'portrait-mask',
  clipId = 'portrait-clip',
  stage = 'live',
}) {
  const layers = buildPortraitLayers({ portrait, size, stage });
  const t = typeof stage === 'number' ? stage : null;

  const outlineAttr =
    stage === 'live'
      ? 'class="p-outline"'
      : t !== null && t >= 4.3
        ? `stroke-opacity="${Math.min(0.9, 0.2 + ((t - 4.3) / 1.0) * 0.7).toFixed(2)}"`
        : 'stroke-opacity="0.18"';

  return `
    <defs>
      <clipPath id="${clipId}">
        <rect x="0" y="0" width="${size}" height="${size}" rx="12"/>
      </clipPath>
      <mask id="${maskId}">
        <rect x="0" y="0" width="${size}" height="${size}" fill="#000000"/>
        <g fill="#FFFFFF">${layers.maskTiles}</g>
        ${layers.sealRect}
      </mask>
    </defs>
    <g transform="translate(${x}, ${y})">
      <rect width="${size}" height="${size}" rx="12" fill="#071426"/>
      <rect x="4" y="4" width="${size - 8}" height="${size - 8}" rx="10" fill="#0A182E" stroke="#1E3A5F" stroke-width="0.8" stroke-opacity="0.5"/>
      <g clip-path="url(#${clipId})">
        ${layers.initSeeds}
        <image href="${portrait.dataUri}" x="0" y="0" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" mask="url(#${maskId})"/>
        <g>${layers.flyingPixels}</g>
        <g>${layers.accentPixels}</g>
      </g>
      <rect x="1" y="1" width="${size - 2}" height="${size - 2}" rx="12" fill="none" stroke="#3B82F6" stroke-width="1.8" ${outlineAttr}/>
      <rect x="3.5" y="3.5" width="${size - 7}" height="${size - 7}" rx="10" fill="none" stroke="#60A5FA" stroke-width="0.6" stroke-opacity="${t !== null && t < 4.5 ? '0.15' : '0.35'}"/>
      ${layers.ambient}
    </g>
  `;
}

/**
 * Renders standalone assets/pixel-portrait(-dark|-light).svg.
 */
export function renderStandalonePortraitSvg({ portrait, themeName = 'dark', theme, stage = 'live' }) {
  const size = 320;
  const pad = 20;
  const width = size + pad * 2; // 360
  const height = size + pad * 2 + 28; // 388

  const isDark = themeName === 'dark';
  const frameBg = '#071426';
  const cardBg = isDark ? theme.card : '#0B1A30';

  const portraitBlock = renderAnimatedPortraitGroup({
    portrait,
    x: pad,
    y: pad,
    size,
    maskId: `standalone-mask-${themeName}`,
    clipId: `standalone-clip-${themeName}`,
    stage,
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Animated natural-color portrait of Pranay Khodade">
  <title>Pranay Khodade — Portrait</title>
  <style>
    ${stage === 'live' ? getPortraitAnimationCss() : ''}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
      .pm-t, .p-seal { opacity: 1 !important; }
      .p-init, .p-fly, .p-accent { opacity: 0 !important; }
      .p-outline { stroke-dashoffset: 0 !important; stroke-opacity: 0.88 !important; }
    }
  </style>
  <rect width="${width}" height="${height}" rx="16" fill="${frameBg}"/>
  <rect x="2" y="2" width="${width - 4}" height="${height - 4}" rx="14" fill="${cardBg}" stroke="#3B82F6" stroke-width="1.4" stroke-opacity="0.75"/>
  ${portraitBlock}
  <text x="${pad}" y="${height - 11}" fill="#94A3B8" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="10" letter-spacing="0.8">PRANAY KHODADE // PORTRAIT</text>
  <rect x="${width - pad - 24}" y="${height - 19}" width="6" height="6" rx="1" fill="#1E40AF"/>
  <rect x="${width - pad - 15}" y="${height - 19}" width="6" height="6" rx="1" fill="#3B82F6"/>
  <rect x="${width - pad - 6}" y="${height - 19}" width="6" height="6" rx="1" fill="#60A5FA"/>
</svg>`;
}

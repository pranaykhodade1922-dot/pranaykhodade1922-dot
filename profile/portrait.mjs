import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Prepares the natural-color cropped portrait JPEG (embedded cleanly as a compact
 * ~22 KB base64 data URI) from the high-resolution source photograph without
 * applying blue tints, monochrome overlays, or destructive pixelation.
 */
export async function buildPortraitData({ rootDir, sourcePhoto, webpPhoto }) {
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

  // Balanced executive crop: preserves full hair, both ears, glasses, beard,
  // natural skin tones, white collar, and navy blazer shoulders.
  const cropSize = Math.round(Math.min(w, h) * 0.64);
  const left = Math.max(0, Math.min(w - cropSize, Math.round(w * 0.492 - cropSize / 2)));
  const top = Math.max(0, Math.min(h - cropSize, Math.round(h * 0.024)));

  const jpegBuf = await sharp(webpPath)
    .extract({ left, top, width: cropSize, height: cropSize })
    .resize(380, 380, { kernel: sharp.kernel.lanczos3 })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();

  return {
    width: 380,
    height: 380,
    dataUri: `data:image/jpeg;base64,${jpegBuf.toString('base64')}`,
    byteLength: jpegBuf.length,
  };
}

/**
 * Evaluates a CSS keyframe opacity/transform state at a specific snapshot time (for previews)
 * or emits full CSS animations when stage === 'live'.
 */
function buildMaskTiles({ size, grid = 12, stage = 'live' }) {
  const tileSize = size / grid;
  const center = (grid - 1) / 2;
  const maxDist = Math.hypot(center, center);

  const maskTiles = [];
  const flashTiles = [];

  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const x = (c * tileSize).toFixed(2);
      const y = (r * tileSize).toFixed(2);
      const w = (tileSize + 0.4).toFixed(2); // tiny overlap prevents subpixel hairlines once settled

      const dist = Math.hypot(c - center, r - center) / maxDist;
      const hash = ((r * 17 + c * 31) % 11) / 11;
      const delay = 0.35 + dist * 1.15 + hash * 0.32;
      const dur = 0.48;

      if (stage === 'live') {
        maskTiles.push(
          `<rect class="m-tile" x="${x}" y="${y}" width="${w}" height="${w}" fill="#FFFFFF" style="animation-delay:${delay.toFixed(2)}s"/>`
        );
        // Subtle blue/light-blue construction square flash only while assembling
        if ((r + c) % 2 === 0) {
          const flashColor = (r * 3 + c) % 4 === 0 ? '#60A5FA' : '#3B82F6';
          flashTiles.push(
            `<rect class="b-flash" x="${x}" y="${y}" width="${(tileSize - 1.2).toFixed(2)}" height="${(tileSize - 1.2).toFixed(2)}" rx="2" fill="${flashColor}" style="animation-delay:${delay.toFixed(2)}s"/>`
          );
        }
      } else {
        const t = stage === 't0' ? 0.05 : stage === 'mid' ? 1.15 : 3.0;
        const p = Math.max(0, Math.min(1, (t - delay) / dur));
        const maskOpacity = stage === 't0' ? 0 : p;
        if (maskOpacity > 0.01) {
          maskTiles.push(
            `<rect x="${x}" y="${y}" width="${w}" height="${w}" fill="#FFFFFF" fill-opacity="${maskOpacity.toFixed(2)}"/>`
          );
        }
        if ((r + c) % 2 === 0 && p > 0.02 && p < 0.95) {
          const flashOpacity = Math.sin(p * Math.PI) * 0.55;
          const flashColor = (r * 3 + c) % 4 === 0 ? '#60A5FA' : '#3B82F6';
          flashTiles.push(
            `<rect x="${x}" y="${y}" width="${(tileSize - 1.2).toFixed(2)}" height="${(tileSize - 1.2).toFixed(2)}" rx="2" fill="${flashColor}" fill-opacity="${flashOpacity.toFixed(2)}"/>`
          );
        }
      }
    }
  }

  return { maskTiles: maskTiles.join(''), flashTiles: flashTiles.join('') };
}

function buildParticles({ size, stage = 'live' }) {
  // 24 converging construction particles (blue & white) + 8 subtle ambient perimeter particles
  const converge = [];
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const targetR = size * (0.18 + ((i * 7) % 5) * 0.07);
    const tx = size / 2 + Math.cos(angle) * targetR;
    const ty = size / 2 + Math.sin(angle) * targetR;
    const sx = size / 2 + Math.cos(angle + 0.35) * (size * 0.56);
    const sy = size / 2 + Math.sin(angle + 0.35) * (size * 0.56);
    const dx = (sx - tx).toFixed(1);
    const dy = (sy - ty).toFixed(1);
    const pSize = i % 3 === 0 ? 4.5 : 3.2;
    const color = i % 4 === 0 ? '#F8FAFC' : i % 2 === 0 ? '#60A5FA' : '#3B82F6';
    const delay = (0.05 + (i % 8) * 0.14).toFixed(2);

    if (stage === 'live') {
      converge.push(
        `<rect class="p-conv" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${pSize}" height="${pSize}" rx="1" fill="${color}" style="--dx:${dx}px;--dy:${dy}px;animation-delay:${delay}s"/>`
      );
    } else {
      const t = stage === 't0' ? 0.05 : stage === 'mid' ? 1.15 : 3.0;
      const d = Number.parseFloat(delay);
      const dur = 1.35;
      const p = Math.max(0, Math.min(1, (t - d) / dur));
      if (t >= d && p < 1) {
        const curX = sx + (tx - sx) * p;
        const curY = sy + (ty - sy) * p;
        const op = p < 0.2 ? p / 0.2 : p > 0.75 ? (1 - p) / 0.25 : 0.9;
        converge.push(
          `<rect x="${curX.toFixed(1)}" y="${curY.toFixed(1)}" width="${pSize}" height="${pSize}" rx="1" fill="${color}" fill-opacity="${op.toFixed(2)}"/>`
        );
      } else if (stage === 't0') {
        converge.push(
          `<rect x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" width="${pSize}" height="${pSize}" rx="1" fill="${color}" fill-opacity="0.85"/>`
        );
      }
    }
  }

  // 8 restrained perimeter ambient particles (around frame corners, never over face)
  const ambientCoords = [
    [10, 10, '#60A5FA', '0s'],
    [size - 15, 10, '#3B82F6', '0.7s'],
    [10, size - 15, '#3B82F6', '1.4s'],
    [size - 15, size - 15, '#60A5FA', '2.1s'],
    [22, 12, '#F8FAFC', '0.4s'],
    [size - 27, 12, '#F8FAFC', '1.1s'],
    [12, 24, '#60A5FA', '1.8s'],
    [size - 17, size - 27, '#60A5FA', '2.5s'],
  ];

  const ambient = ambientCoords
    .map(([ax, ay, col, del]) => {
      if (stage === 't0') return '';
      const op = stage === 'mid' ? 0.35 : 0.65;
      if (stage === 'live') {
        return `<rect class="p-amb" x="${ax}" y="${ay}" width="4.5" height="4.5" rx="1" fill="${col}" style="animation-delay:${del}"/>`;
      }
      return `<rect x="${ax}" y="${ay}" width="4.5" height="4.5" rx="1" fill="${col}" fill-opacity="${op}"/>`;
    })
    .join('');

  return { converge: converge.join(''), ambient };
}

/**
 * Returns CSS rules needed for the animated natural-color portrait reveal.
 */
export function getPortraitAnimationCss() {
  return `
    .m-tile { opacity: 1; animation: maskTileIn 0.48s cubic-bezier(0.22, 1, 0.36, 1) both; }
    .m-seal { opacity: 1; animation: maskSeal 2.45s ease-out both; }
    .b-flash { opacity: 0; animation: buildFlash 0.52s ease-out both; }
    .p-conv { opacity: 0; animation: particleConv 1.35s cubic-bezier(0.16, 1, 0.3, 1) both; }
    .p-amb { opacity: 0.6; animation: particleAmb 3.8s ease-in-out 2.2s infinite; }
    .p-outline { stroke-dasharray: 1160; stroke-dashoffset: 0; stroke-opacity: 0.88; animation: outlineDraw 1.0s ease-out 1.85s both, outlineGlow 4.0s ease-in-out 2.9s infinite; }
    @keyframes maskTileIn {
      0% { opacity: 0; }
      100% { opacity: 1; }
    }
    @keyframes maskSeal {
      0%, 80% { opacity: 0; }
      100% { opacity: 1; }
    }
    @keyframes buildFlash {
      0% { opacity: 0; }
      35% { opacity: 0.55; }
      100% { opacity: 0; }
    }
    @keyframes particleConv {
      0% { opacity: 0; transform: translate(var(--dx), var(--dy)); }
      20% { opacity: 0.95; }
      80% { opacity: 0.75; transform: translate(0px, 0px); }
      100% { opacity: 0; transform: translate(0px, 0px); }
    }
    @keyframes particleAmb {
      0%, 100% { opacity: 0.35; transform: translateY(0px); }
      50% { opacity: 0.85; transform: translateY(-2.5px); }
    }
    @keyframes outlineDraw {
      0% { stroke-dashoffset: 1160; stroke-opacity: 0.2; }
      100% { stroke-dashoffset: 0; stroke-opacity: 0.9; }
    }
    @keyframes outlineGlow {
      0%, 100% { stroke-opacity: 0.65; }
      50% { stroke-opacity: 1; }
    }
  `;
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
  const { maskTiles, flashTiles } = buildMaskTiles({ size, grid: 12, stage });
  const { converge, ambient } = buildParticles({ size, stage });

  const outlineAttr =
    stage === 'live'
      ? 'class="p-outline"'
      : stage === 't0'
        ? 'stroke-opacity="0.2"'
        : stage === 'mid'
          ? 'stroke-opacity="0.45"'
          : 'stroke-opacity="0.9"';

  const sealRect =
    stage === 'live'
      ? `<rect class="m-seal" x="0" y="0" width="${size}" height="${size}" fill="#FFFFFF"/>`
      : stage === 'final'
        ? `<rect x="0" y="0" width="${size}" height="${size}" fill="#FFFFFF"/>`
        : '';

  return `
    <defs>
      <clipPath id="${clipId}">
        <rect x="0" y="0" width="${size}" height="${size}" rx="12"/>
      </clipPath>
      <mask id="${maskId}">
        <rect x="0" y="0" width="${size}" height="${size}" fill="#000000"/>
        ${maskTiles}
        ${sealRect}
      </mask>
    </defs>
    <g transform="translate(${x}, ${y})">
      <!-- Dark navy foundation -->
      <rect width="${size}" height="${size}" rx="12" fill="#071426"/>
      <!-- Subtle blueprint grid visible before reveal -->
      <rect x="4" y="4" width="${size - 8}" height="${size - 8}" rx="10" fill="#0A182E" stroke="#1E3A5F" stroke-width="0.8" stroke-opacity="0.5"/>
      <!-- Real natural-color photograph revealed through animated pixel-grid mask -->
      <g clip-path="url(#${clipId})">
        <image href="${portrait.dataUri}" x="0" y="0" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" mask="url(#${maskId})"/>
        <g>${flashTiles}</g>
        <g>${converge}</g>
      </g>
      <!-- Subtle electric-blue animated outline -->
      <rect x="1" y="1" width="${size - 2}" height="${size - 2}" rx="12" fill="none" stroke="#3B82F6" stroke-width="1.8" ${outlineAttr}/>
      <rect x="3.5" y="3.5" width="${size - 7}" height="${size - 7}" rx="10" fill="none" stroke="#60A5FA" stroke-width="0.6" stroke-opacity="${stage === 't0' ? '0.1' : '0.35'}"/>
      ${ambient}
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
      .m-tile { opacity: 1 !important; }
      .b-flash, .p-conv { opacity: 0 !important; }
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

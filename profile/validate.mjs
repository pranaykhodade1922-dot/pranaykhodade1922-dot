import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as parseYaml } from 'js-yaml';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const failures = [];
const passes = [];

function check(condition, okMsg, failMsg) {
  if (condition) {
    passes.push(okMsg);
  } else {
    failures.push(failMsg);
  }
}

async function runValidation() {
  const config = JSON.parse(await fs.readFile(path.join(ROOT_DIR, 'profile/config.json'), 'utf8'));
  const data = JSON.parse(await fs.readFile(path.join(ROOT_DIR, 'profile/data.json'), 'utf8'));
  const readme = await fs.readFile(path.join(ROOT_DIR, 'README.md'), 'utf8');

  // 1. Verify original headshot and WebP asset
  const srcPhotoPath = path.join(ROOT_DIR, config.portrait.sourcePhoto);
  const webpPath = path.join(ROOT_DIR, config.portrait.webpPhoto);
  const srcStat = await fs.stat(srcPhotoPath).catch(() => null);
  const webpStat = await fs.stat(webpPath).catch(() => null);
  check(Boolean(srcStat?.isFile()), 'Source headshot exists', 'Missing source headshot');
  check(Boolean(webpStat?.isFile() && webpStat.size > 1000), 'Generated profile-photo.webp exists', 'Missing or empty profile-photo.webp');
  if (webpStat) {
    const meta = await sharp(webpPath).metadata();
    check(meta.format === 'webp' && meta.width >= 512 && meta.height >= 512, `profile-photo.webp verified (${meta.width}x${meta.height})`, 'Invalid profile-photo.webp metadata');
  }

  // 2. Verify all README asset references exist & have dark/light pairs
  const assetRefs = Array.from(readme.matchAll(/(?:src|srcset)="(assets\/[^"]+)"/g), (m) => m[1]);
  const uniqueAssets = [...new Set(assetRefs)].filter((rel) => rel.toLowerCase().endsWith(".svg"));
  check(uniqueAssets.length >= 12, `README references ${uniqueAssets.length} visual assets`, `Expected at least 12 visual assets, got ${uniqueAssets.length}`);

  const allExpectedSvgs = new Set(uniqueAssets);

  for (const rel of allExpectedSvgs) {
    const abs = path.join(ROOT_DIR, rel);
    const raw = await fs.readFile(abs, 'utf8').catch(() => null);
    check(Boolean(raw), `Exists: ${rel}`, `Missing SVG: ${rel}`);
    if (!raw) continue;

    check(raw.startsWith('<svg ') && raw.trimEnd().endsWith('</svg>'), `Valid SVG root: ${rel}`, `Malformed SVG root in ${rel}`);
    check(raw.includes('role="img"') && raw.includes('<title') && (raw.includes('aria-label=') || raw.includes('aria-labelledby=')), `Accessible metadata: ${rel}`, `Missing accessibility attributes in ${rel}`);
    check(!raw.includes('<animate') || raw.includes('prefers-reduced-motion: reduce'), `Reduced-motion fallback or static SVG: ${rel}`, `Missing reduced-motion fallback in ${rel}`);
    check(!/\b(undefined|NaN)\b/.test(raw), `No undefined/NaN leaks: ${rel}`, `Found undefined/NaN in ${rel}`);

    // Rasterize with sharp to guarantee librsvg/GitHub SVG compatibility
    const buf = await sharp(Buffer.from(raw)).png().toBuffer().catch((err) => {
      failures.push(`Sharp SVG rasterization failed for ${rel}: ${err.message}`);
      return null;
    });
    check(Boolean(buf && buf.length > 0), `Rasterizable SVG: ${rel} (${(Buffer.byteLength(raw) / 1024).toFixed(1)} KB)`, `Failed to rasterize ${rel}`);
  }

  // 3. Verify the new animated hero stays within a practical size budget.
  const heroStat = await fs.stat(path.join(ROOT_DIR, 'assets/portfolio-hero-dark.svg')).catch(() => null);
  check(
    Boolean(heroStat && heroStat.size <= 90 * 1024),
    heroStat ? `Hero SVG size within 90 KB budget (${(heroStat.size / 1024).toFixed(1)} KB)` : 'Hero SVG size unavailable',
    heroStat ? `Hero SVG exceeds 90 KB budget (${(heroStat.size / 1024).toFixed(1)} KB)` : 'Missing generated hero SVG'
  );
  check(
    !readme.includes('campuskhulasa-waitlist.vercel.app') &&
      !readme.includes('assets/header-dark.svg') &&
      !readme.includes('assets/project-campuskhulasa-dark.svg'),
    'README uses the new visual system and current CampusKhulasa link',
    'Legacy visual assets or stale CampusKhulasa reference remain in README'
  );

  // 4. Verify animated natural-color portrait uses embedded real photo & 16x16 optimized mask reveal
  const portraitSvg = await fs.readFile(path.join(ROOT_DIR, 'assets/pixel-portrait.svg'), 'utf8');
  const maskTileCount = (portraitSvg.match(/class="pm-t /g) || []).length;
  check(
    portraitSvg.includes('data:image/jpeg;base64,') &&
      portraitSvg.includes('<mask id=') &&
      maskTileCount >= 256,
    `Natural-color portrait & 16x16 optimized reveal mask verified (${maskTileCount} mask tiles)`,
    `Portrait validation failed (hasPhoto=${portraitSvg.includes('data:image/jpeg;base64,')}, maskTiles=${maskTileCount})`
  );

  // 5. Verify data.json auth/staleness metadata & language 100-square rule
  check(
    ['authenticated', 'unauthenticated', 'invalid_token'].includes(data.authMode),
    `Valid authMode recorded: ${data.authMode}`,
    `Missing or invalid data.authMode: ${data.authMode}`
  );
  check(typeof data.stale === 'boolean', `Stale flag recorded: ${data.stale}`, 'Missing boolean data.stale');
  if (data.languages?.languages?.length > 0) {
    const sqSum = data.languages.languages.reduce((acc, l) => acc + l.squares, 0);
    check(sqSum === 100, `Language squares sum to exactly 100`, `Language squares sum to ${sqSum} instead of 100`);
  } else {
    passes.push('Language data empty (rate-limited fallback rendered cleanly as Unavailable)');
  }

  // 6. Verify GitHub Actions workflow YAML
  const wfPath = path.join(ROOT_DIR, '.github/workflows/profile-cards.yml');
  const wfRaw = await fs.readFile(wfPath, 'utf8');
  const wfParsed = parseYaml(wfRaw);
  check(Boolean(wfParsed?.on?.schedule && wfParsed?.jobs?.['update-cards']), 'Workflow YAML valid with daily schedule', 'Invalid profile-cards.yml structure');
  check(!/ghp_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+/.test(wfRaw), 'No hardcoded tokens in workflow', 'Potential hardcoded token detected in workflow');

  // 7. Verify the new portfolio section order.
  const markers = [
    'assets/portfolio-hero-dark.svg',
    '## 01 / About',
    'assets/portfolio-journey-dark.svg',
    '## 02 / Selected Work',
    'assets/portfolio-project-campuskhulasa-dark.svg',
    '## 03 / Open-Source Engineering',
    '## 04 / Technology',
    '## 05 / GitHub Activity',
    '## 06 / Connect',
    'assets/portfolio-footer-dark.svg',
  ];
  let lastIdx = -1;
  let orderOk = true;
  for (const marker of markers) {
    const idx = readme.indexOf(marker);
    if (idx <= lastIdx) orderOk = false;
    lastIdx = idx;
  }
  check(orderOk, 'README sections ordered A through I', 'README section ordering mismatch');

  console.log(`Validation passed: ${passes.length} checks.`);
  if (failures.length > 0) {
    console.error(`Validation FAILED (${failures.length}):`);
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
  }
}

await runValidation();

import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAllAssets } from './render.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
};

function buildPreviewHtml(theme = 'dark', cacheBust = Date.now()) {
  const isDark = theme !== 'light';
  const bg = isDark ? '#0D1117' : '#FFFFFF';
  const fg = isDark ? '#E2E8F0' : '#0F172A';
  const border = isDark ? '#1E3A5F' : '#CBD5E1';
  const suffix = isDark ? 'dark' : 'light';
  const other = isDark ? 'light' : 'dark';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Pranay Khodade — GitHub Profile Preview (${suffix})</title>
  <style>
    body { margin: 0; padding: 24px; background: ${bg}; color: ${fg}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    .toolbar { max-width: 880px; margin: 0 auto 20px; display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border: 1px solid ${border}; border-radius: 10px; }
    .btn { color: #3B82F6; text-decoration: none; font-weight: 600; font-size: 14px; margin-left: 14px; }
    .container { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
    .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
    img { width: 100%; height: auto; display: block; border-radius: 12px; }
    @media (max-width: 720px) { .grid-2, .grid-4 { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <div class="toolbar">
    <strong>GitHub README Local Preview (${suffix.toUpperCase()})</strong>
    <div>
      <a class="btn" href="/?theme=${suffix}&t=${cacheBust}">Replay Animation</a>
      <a class="btn" href="/?theme=${other}">Switch to ${other}</a>
      <a class="btn" href="/rerender">Re-render SVGs</a>
      <a class="btn" href="/assets/pixel-portrait.svg" target="_blank">Portrait SVG</a>
    </div>
  </div>
  <main class="container">
    <img src="/assets/header-${suffix}.svg?t=${cacheBust}" alt="Header" />
    <img src="/assets/about-timeline-${suffix}.svg" alt="About Timeline" />
    <img src="/assets/tech-stack-${suffix}.svg" alt="Tech Stack" />
    <img src="/assets/github-stats-${suffix}.svg" alt="GitHub Stats" />
    <img src="/assets/languages-${suffix}.svg" alt="Languages" />
    <img src="/assets/streak-${suffix}.svg" alt="Contribution Streak" />
    <div class="grid-2">
      <a href="https://github.com/pranaykhodade1922-dot"><img src="/assets/project-vyapaar-saathi-${suffix}.svg" alt="Vyapaar Saathi" /></a>
      <a href="https://github.com/pranaykhodade1922-dot/TrustGuard"><img src="/assets/project-trustguard-${suffix}.svg" alt="TrustGuard AI" /></a>
      <a href="https://github.com/pranaykhodade1922-dot/RazorGuard-AI-Merchant-Customer-Collusion-Detector"><img src="/assets/project-razorguard-${suffix}.svg" alt="RazorGuard-AI" /></a>
      <a href="https://campuskhulasa-waitlist.vercel.app/"><img src="/assets/project-campuskhulasa-${suffix}.svg" alt="CampusKhulasa" /></a>
    </div>
    <div class="grid-4">
      <a href="https://github.com/pranaykhodade1922-dot"><img src="/assets/social-github-${suffix}.svg" alt="GitHub" /></a>
      <a href="https://linkedin.com/in/pranay-khodade/"><img src="/assets/social-linkedin-${suffix}.svg" alt="LinkedIn" /></a>
      <a href="https://www.instagram.com/_official_pranay_45_/"><img src="/assets/social-instagram-${suffix}.svg" alt="Instagram" /></a>
      <a href="mailto:pranaykhodade1922@gmail.com"><img src="/assets/social-email-${suffix}.svg" alt="Email" /></a>
    </div>
    <img src="/assets/footer-${suffix}.svg" alt="Footer" />
  </main>
</body>
</html>`;
}

const port = Number.parseInt(process.env.PORT || '4173', 10);
await renderAllAssets();

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    if (reqUrl.pathname === '/' || reqUrl.pathname === '/index.html') {
      const theme = reqUrl.searchParams.get('theme') === 'light' ? 'light' : 'dark';
      res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'], 'Cache-Control': 'no-store' });
      res.end(buildPreviewHtml(theme));
      return;
    }

    if (reqUrl.pathname === '/rerender') {
      await renderAllAssets();
      res.writeHead(302, { Location: '/' });
      res.end();
      return;
    }

    const relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
    if (!relPath.startsWith('assets/') && !relPath.startsWith('profile/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const absPath = path.resolve(ROOT_DIR, relPath);
    if (!absPath.startsWith(ROOT_DIR)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const content = await fs.readFile(absPath);
    const ext = path.extname(absPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  } catch (err) {
    res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(err.code === 'ENOENT' ? 'Not Found' : `Error: ${err.message}`);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Profile preview server running at http://127.0.0.1:${port}`);
});

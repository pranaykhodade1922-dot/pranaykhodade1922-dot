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
  const bg = isDark ? '#07111F' : '#F4F7FB';
  const fg = isDark ? '#F4F8FC' : '#142338';
  const border = isDark ? '#203B55' : '#D5E0EB';
  const suffix = isDark ? 'dark' : 'light';
  const other = isDark ? 'light' : 'dark';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Pranay Khodade — Portfolio Preview</title><style>
  *{box-sizing:border-box}body{margin:0;padding:24px;background:${bg};color:${fg};font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}.toolbar,.container{max-width:1000px;margin:0 auto}.toolbar{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 16px;margin-bottom:20px;border:1px solid ${border};border-radius:12px}.btn{color:#3989d8;text-decoration:none;font-size:13px;font-weight:650;margin-left:12px}.container{display:flex;flex-direction:column;gap:18px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}img{display:block;width:100%;height:auto;border-radius:16px}.label{font-size:12px;letter-spacing:2px;color:#168a78;font-weight:800;margin:8px 0}.copy{line-height:1.65;color:${fg}}@media(max-width:680px){body{padding:10px}.toolbar{align-items:flex-start;flex-direction:column}.btn{margin:0 10px 0 0}.grid{grid-template-columns:1fr}}
  </style></head><body><div class="toolbar"><strong>Portfolio Preview · ${suffix.toUpperCase()}</strong><nav><a class="btn" href="/?theme=${suffix}&t=${cacheBust}">Replay</a><a class="btn" href="/?theme=${other}">Switch theme</a><a class="btn" href="/rerender">Refresh data</a></nav></div><main class="container">
  <img src="/assets/portfolio-hero-${suffix}.svg?t=${cacheBust}" alt="Animated portfolio hero"/>
  <section class="copy"><div class="label">ABOUT</div><h2>Build useful things. Learn deeply. Ship thoughtfully.</h2><p>Software development · AI engineering · Full-stack product work</p></section>
  <img src="/assets/portfolio-journey-${suffix}.svg" alt="Engineering journey"/>
  <section><div class="label">SELECTED WORK</div><div class="grid">
    <img src="/assets/portfolio-project-campuskhulasa-${suffix}.svg" alt="CampusKhulasa"/>
    <img src="/assets/portfolio-project-trustguard-${suffix}.svg" alt="TrustGuard AI"/>
    <img src="/assets/portfolio-project-razorguard-${suffix}.svg" alt="RazorGuard AI"/>
    <img src="/assets/portfolio-project-vyapaar-saathi-${suffix}.svg" alt="Vyapaar Saathi"/>
  </div></section>
  <section><div class="label">TECHNOLOGY TOOLKIT</div><img src="/assets/portfolio-toolkit-${suffix}.svg" alt="Technology toolkit"/></section>
  <section><div class="label">GITHUB ACTIVITY</div><img src="/assets/github-stats-${suffix}.svg" alt="GitHub statistics"/><img src="/assets/streak-${suffix}.svg" alt="Contribution streak"/></section>
  <img src="/assets/portfolio-footer-${suffix}.svg" alt="Contact footer"/>
  </main></body></html>`;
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

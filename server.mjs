// Statisk server utan byggsteg, plus /api/district som hämtar en stadsdel från OpenStreetMap, /api/research
// som låter en modell läsa in sig på den, och /api/chat till assistenten. Nyckeln stannar här.
import { createServer } from 'node:http';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DISTRICTS, fetchCity, slugOf } from './src/city/fetch.mjs';
import { chat, research } from './src/ai/server.mjs';

const PORT = Number(process.env.PORT) || 8290, HOST = process.env.HOST || '127.0.0.1';   // bara lokalt: /api/chat kostar pengar
const ROOT = fileURLToPath(new URL('.', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const PUBLIC = /^\/(index\.html|src\/.*\.(js|css)|vendor\/.*\.js|data\/(evidence\.json|districts\/[a-z0-9-]+\/(city|dossier|profile|ideas)\.json)|docs\/.*\.png)$/;

async function body(req, limit = 4e6) { let n = 0; const c = []; for await (const x of req) { n += x.length; if (n > limit) throw new Error('för stort'); c.push(x); } return JSON.parse(Buffer.concat(c).toString('utf8')); }
// En sida någon annanstans ska inte kunna spendera krediten: JSON krävs, och Origin måste vara vår
const ours = (req) => /^application\/json/.test(req.headers['content-type'] ?? '') && (!req.headers.origin || req.headers.origin === `http://${req.headers.host}`);
const local = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

async function districts() {
  const out = [];
  for (const slug of await readdir(DISTRICTS).catch(() => [])) {
    const has = async (f) => readFile(join(DISTRICTS, slug, f), 'utf8').then(JSON.parse, () => null), city = await has('city.json');
    if (city) out.push({ slug, name: city.name, dossier: !!(await has('dossier.json')) });
  }
  return out;
}

createServer(async (req, res) => {
  const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  try {
    if (HOST === '127.0.0.1' && !local.has(req.headers.host)) return send(403, { error: 'fel värd' });
    const url = new URL(req.url, `http://${req.headers.host}`), path = url.pathname === '/' ? '/index.html' : normalize(decodeURIComponent(url.pathname));
    if (path === '/api/districts') return send(200, { districts: await districts(), ai: !!process.env.OPENROUTER_API_KEY });
    if (path.startsWith('/api/')) {
      if (req.method !== 'POST' || !ours(req)) return send(403, { error: 'inte från den här sidan' });
      const q = await body(req);
      if (path === '/api/district') { const city = await fetchCity(String(q.name ?? '').slice(0, 120)); return send(200, { slug: city.slug }); }
      if (path === '/api/research') {
        const slug = slugOf(String(q.slug ?? '')), city = JSON.parse(await readFile(join(DISTRICTS, slug, 'city.json'), 'utf8'));
        const out = await research(city); await mkdir(join(DISTRICTS, slug), { recursive: true });
        await writeFile(join(DISTRICTS, slug, 'dossier.json'), JSON.stringify(out.dossier, null, 1)); await writeFile(join(DISTRICTS, slug, 'profile.json'), JSON.stringify(out.profile, null, 1)); await writeFile(join(DISTRICTS, slug, 'ideas.json'), JSON.stringify(out.ideas, null, 1));
        return send(200, { ok: true, cost: out.cost });
      }
      if (path === '/api/chat') return send(200, await chat(q));
      return send(404, { error: 'finns inte' });
    }
    if (!PUBLIC.test(path)) { res.writeHead(404); return res.end('404'); }
    const data = await readFile(join(ROOT, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch (e) { if (e.code === 'ENOENT') { res.writeHead(404); res.end('404'); } else { console.error(e); send(500, { error: e.message }); } }
}).listen(PORT, HOST, () => console.log(`Citywerk → http://localhost:${PORT}`));

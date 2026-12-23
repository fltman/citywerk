import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = 8397, root = fileURLToPath(new URL('..', import.meta.url)), srv = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, PORT, OPENROUTER_API_KEY: '' } });
await new Promise((yes, no) => { srv.stdout.on('data', yes); srv.on('exit', no); }); test.after(() => srv.kill());
const ask = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((yes, no) => { const r = request({ host: '127.0.0.1', port: PORT, path, method, headers: { Host: `localhost:${PORT}`, ...headers } }, (s) => { let t = ''; s.on('data', (d) => (t += d)); s.on('end', () => yes({ status: s.statusCode, text: t })); }); r.on('error', no); r.end(body); });
const J = { 'Content-Type': 'application/json' };
test('sidan och kartan serveras', async () => { assert.equal((await ask('/')).status, 200); assert.equal((await ask('/data/districts/vallingby/city.json')).status, 200); });
test('inget annat i mappen går att läsa', async () => { for (const p of ['/server.mjs', '/package.json', '/.env', '/src/../server.mjs', '/src/%2e%2e/server.mjs', '/src/%2e%2e/%2e%2e/%2e%2e/.zshrc', '/src/ai/server.mjs', '/data/districts/../../package.json']) assert.equal((await ask(p)).status, 404, p); });
test('andra sidor kan inte spendera pengar här', async () => {
  assert.equal((await ask('/api/chat', { method: 'POST', headers: { ...J, Origin: 'https://ond.example' }, body: '{}' })).status, 403); assert.equal((await ask('/api/chat', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 403);
  assert.equal((await ask('/api/research', { headers: J })).status, 403); assert.equal((await ask('/', { headers: { Host: 'ond.example' } })).status, 403);
});
test('utan nyckel säger den vad som fattas', async () => { const r = await ask('/api/chat', { method: 'POST', headers: J, body: JSON.stringify({ slug: 'vallingby', messages: [{ role: 'user', content: 'hej' }] }) }); assert.equal(r.status, 500); assert.match(r.text, /OPENROUTER_API_KEY/); });

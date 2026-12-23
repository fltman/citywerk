// Öppnar Citywerk i en riktig webbläsare och fotograferar: node test/shot.mjs ut.png "js att köra" [bredd höjd]
import { chromium } from 'playwright';
const [, , out = 'test/out/shot.png', js = '', w = 1600, h = 1000, wait = 1500] = process.argv;
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } }); const log = [];
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log.push(`${m.type()}: ${m.text()}`); }); p.on('pageerror', (e) => log.push(`fel: ${e.message}\n${e.stack?.split('\n').slice(1, 4).join('\n')}`));
const t = Date.now(); await p.goto(process.env.CITYWERK_URL ?? 'http://localhost:8290/'); const ok = await p.waitForFunction(() => window.citywerk?.ready, null, { timeout: 45000 }).then(() => true, () => false);
console.log(ok ? `klar efter ${Date.now() - t} ms` : `inte klar: ${await p.textContent('#boot-text').catch(() => '')}`);
if (js) { const r = await p.evaluate(`(async () => { const app = window.citywerk; ${js} })()`).catch((e) => `FEL ${e.message}`); if (r !== undefined) console.log(typeof r === 'string' ? r : JSON.stringify(r)); }
await p.waitForTimeout(+wait); await p.screenshot({ path: out }); console.log([...new Set(log)].slice(0, 14).join('\n')); await b.close();

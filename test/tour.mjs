// En rundtur med flera bilder ur samma webbläsare: node test/tour.mjs [namn …]
import { chromium } from 'playwright';
const only = process.argv.slice(2), b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), log = new Set();
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log.add(`${m.type()}: ${m.text()}`); }); p.on('pageerror', (e) => log.add(`fel: ${e.message}\n${e.stack?.split('\n').slice(1, 4).join('\n')}`));
await p.goto(`${process.env.CITYWERK_URL ?? 'http://localhost:8290/'}${process.env.PLATS ? `?plats=${process.env.PLATS}` : ''}`); await p.waitForFunction(() => window.citywerk?.ready, null, { timeout: 45000 });
const S = {
  närbild: ["app.load(app.ideas[4].patch); app.setTime(19.2); Object.assign(app.view.goal,{dist:300,pitch:.36,yaw:2.4,x:60,z:110}); await app.settled()", 2500],
  idéer: ["app.play(false); app.setTime(17.2); app.panels.show('patch')", 1200],
  patch: ["app.load(app.ideas[1].patch); app.setTime(18.7); app.panels.show('patch'); Object.assign(app.view.goal,{dist:760,pitch:.5,yaw:-.7}); await app.settled()", 2200],
  dom: ["document.querySelector('#panel .btn.accent').click()", 6500],
  upptäck: ["app.panels.show('discover'); app.panels.toggle()", 16000],
  fynd: ["app.panels.toggle(); const i = app.search.cells.map((c,i)=>[c?.score??-1,i]).sort((a,b)=>b[0]-a[0])[0][1]; app.panels.pick(i); app.setTime(20.4)", 7500],
  år: ["app.load(app.ideas[1].patch); app.panels.show('years')", 14000],
  platsen: ["app.panels.show('dossier')", 900],
  modell: ["app.panels.sub='modell'; app.panels.render()", 700],
  bevis: ["app.panels.sub='bevis'; app.panels.render()", 700],
  ai: ["app.panels.show('chat')", 700],
  fråga: ["app.load({set:{},add:[],cables:[],world:{}}); app.panels.show('chat'); app.chat.send('Vad gör vi med kvällarna? Hitta något oväntat som bara skulle fungera här.'); for (let i=0;i<560 && app.chat.busy;i++) await new Promise(r=>setTimeout(r,250)); console.warn('KOSTNAD '+app.chat.cost); app.setTime(20.2)", 2500],
  meny: ["app.panels.show(null); document.getElementById('add-btn').click()", 900],
};
for (const [n, [js, wait]] of Object.entries(S)) { if (only.length && !only.includes(n)) continue; const r = await p.evaluate(`(async () => { const app = window.citywerk; ${js} })()`).catch((e) => log.add(`${n}: ${e.message}`)); void r; await p.waitForTimeout(wait); await p.screenshot({ path: `test/out/${process.env.PLATS ? process.env.PLATS + '-' : ''}${n}.png` }); }
console.log([...log].join('\n') || 'inga fel'); await b.close();

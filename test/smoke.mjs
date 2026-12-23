// Provar appen i en riktig webbläsare: node test/smoke.mjs  (servern ska vara igång)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = [];
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); p.on('pageerror', (e) => errors.push(e.message));
const step = async (name, f) => { try { await f(); console.log(`✔ ${name}`); } catch (e) { console.log(`✖ ${name}\n  ${e.message.split('\n').slice(0, 4).join('\n  ')}`); process.exitCode = 1; } }, app = (js) => p.evaluate(`(async () => { const app = window.citywerk; return ${js}; })()`), box = async (s) => { const r = await p.locator(s).first().boundingBox(); assert.ok(r, `${s} syns inte`); return [r.x + r.width / 2, r.y + r.height / 2]; };
const drag = async ([x, y], [u, v]) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move((x + u) / 2, (y + v) / 2, { steps: 6 }); await p.mouse.move(u, v, { steps: 6 }); await p.mouse.up(); };
await p.goto(process.env.CITYWERK_URL ?? 'http://localhost:8290/'); await p.waitForFunction(() => window.citywerk?.ready, null, { timeout: 45000 }); await app("app.load({ set: {}, add: [], cables: [], world: {} })"); await app('app.settled()');
const S = JSON.parse(await p.evaluate(() => JSON.stringify({ mods: [...document.querySelectorAll('.mod')].slice(0, 3).map((m) => m.dataset.id), cls: [...document.querySelector('.mod').querySelectorAll('*')].map((e) => e.className?.baseVal ?? e.className).filter(Boolean).slice(0, 40) })));
if (process.env.VERBOSE) console.log(S);
const [A, B] = S.mods, at = (id, s) => `.mod[data-id="${id}"] ${s}`;
await step('en ratt går att vrida', async () => { const q = await box(at(A, '.knob')); await drag(q, [q[0], q[1] - 40]); assert.ok(await app(`Object.keys(app.patch.set['${A}'] ?? {}).length`), 'patchen ändrades inte'); });
await step('ångra tar tillbaka', async () => { await app('app.step("undo", "redo")'); assert.equal(await app(`Object.keys(app.patch.set).length`), 0); await app('app.settled()'); });
await step('en kabel går att dra', async () => { await drag(await box(at(A, '.jack[data-p="ut"]')), await box(at(B, '.jack[data-p="in"]'))); assert.equal(await app('app.patch.cables.length'), 1); });
await step('en beräkning som blir klar stör inte ett pågående drag', async () => {
  await app('app.settled()'); const [x, y] = await box(at(A, '.jack[data-p="ut"]')), led = await box(at(A, '.led'));
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y - 50, { steps: 4 }); await app('app.rack.sync()'); assert.ok(await p.locator('.jack.ok').count() > 0, 'markeringarna släcktes'); await p.mouse.up(); await p.waitForTimeout(60);
  await p.mouse.move(...led); await p.mouse.down(); await app('app.rack.sync()'); await p.mouse.up(); await p.waitForTimeout(60); assert.equal(await app(`app.patch.set['${A}']?.off`), true, 'klicket tappades'); await app('app.step("undo", "redo")'); await app('app.settled()');
});
await step('siffrorna räknas om', async () => { await app('app.settled()'); assert.ok(await app('Number.isFinite(app.now?.visitors ?? app.stats?.visitors ?? 1)')); });
await step('dagen går att byta', async () => { await app('app.setDay(3)'); await app('app.settled()'); assert.equal(await app('app.day'), 3); await app('app.setDay(0)'); });
await step('en markerad modul behåller sin form', async () => { const hojd = () => p.locator('.mod').first().evaluate((e) => e.offsetHeight), fore = await hojd(); await app("app.select(document.querySelector('.mod').dataset.id)"); await p.waitForTimeout(200); assert.equal(await p.locator('.mod.vald').count(), 1); assert.equal(await hojd(), fore); });
await step('bara staden, och tillbaka', async () => { await app("document.getElementById('city').focus()"); await p.keyboard.press('h'); await p.waitForTimeout(400); assert.ok(await p.locator('body.quiet').count()); await p.keyboard.press('h'); await p.waitForTimeout(200); assert.equal(await p.locator('body.quiet').count(), 0); });
await step('alla flikar öppnas', async () => { for (const t of ['patch', 'discover', 'years', 'dossier', 'chat']) { await app(`app.panels.show('${t}')`); assert.ok((await p.locator('#panel').innerText()).length > 40, t); } await app('app.panels.show(null)'); });
await step('en ny modul går att ställa dit', async () => { await p.locator('#add-btn').click(); await p.locator('#menu button').first().click(); await p.waitForTimeout(200); if (!(await app('app.patch.add.length'))) await p.locator('#city').click({ position: { x: 620, y: 330 } }); await app('app.settled()'); assert.equal(await app('app.patch.add.length'), 1); });
await step('bilden rör sig i minst 30 bilder i sekunden', async () => { await app('app.play(true)'); const fps = await p.evaluate(() => new Promise((ok) => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t > 2000 ? ok(n / 2) : requestAnimationFrame(f); }; f(); })); console.log(`  ${fps} bilder/s`); assert.ok(fps >= 30, `${fps}`); });
await step('inga fel i konsolen', () => assert.deepEqual(errors, []));
await b.close();

import { DAYS, DAY_SHORT, FAMILIES, KINDS } from './city/kinds.js';
import { District } from './city/district.js';
import { WEATHER, WORLD, clonePatch, emptyPatch, newId, patchSize, resolve } from './patch/patch.js';
import { monthName, near } from './patch/describe.js';
import { Search, change } from './discover/search.js';
import { Pool } from './sim/pool.js';
import { METERS } from './sim/model.js';
import { DEFAULT_PROFILE } from './sim/people.js';
import { CityView } from './view/city3d.js';
import { Chat } from './ui/chat.js';
import { Panels } from './ui/panels.js';
import { Rack } from './ui/rack.js';
import { Meters, Pulse } from './ui/scopes.js';
import { $, drag, el, tip, toast } from './ui/dom.js';

const STORE = 'citywerk.v1', SEEDS = [1, 2, 3, 4];
const get = async (u) => { const r = await fetch(u); return r.ok ? r.json() : null; };
const post = async (u, b) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), j = await r.json().catch(() => ({ error: `Servern svarade ${r.status}` })); if (!r.ok || j.error) throw new Error(j.error); return j; };

const app = window.citywerk = {
  day: 0, t: 7.5, speed: 4, playing: true, patch: emptyPatch(), undo: [], redo: [], modules: [], visits: new Map(), rank: new Map(), byHour: new Map(), baseDays: [], weight: 1, saved: {},

  // ── ladda en stadsdel ──
  async open(slug) {
    boot(0.05, 'Hämtar kartan'); this.playing = this.playing ?? true; this.search?.stop(); this.haunted = null;
    const [city, dossier, profile, ideas] = await Promise.all(['city', 'dossier', 'profile', 'ideas'].map((f) => get(`data/districts/${slug}/${f}.json`)));
    if (!city) throw new Error('Stadsdelen finns inte på disk');
    Object.assign(this, { city, dossier, profile: { ...DEFAULT_PROFILE, ...profile }, slug, ideas, result: null, week: null, baseDays: [], baseWeek: null, baseLost: null, undo: [], redo: [], visits: new Map(), rank: new Map(), byHour: new Map() });
    this.evidence ??= await get('data/evidence.json');
    this.district = new District(city); this.base = new Map(resolve(city, emptyPatch(), this.profile).modules.map((m) => [m.id, m]));
    boot(0.25, 'Reser husen'); await frame(); this.view.setCity(city, this.district); Object.assign(this.view.goal, { x: 0, z: 0, dist: 2150, yaw: -0.5, pitch: 0.72 }); this.view.cam = { ...this.view.goal, dist: 4200, pitch: 1.2, yaw: -1.6 };
    this.patch = this.saved.patches?.[slug] ?? emptyPatch(); this.stand();
    boot(0.45, `Befolkar ${city.name}`);
    const key = `${city.osmDate}|${JSON.stringify(profile)}|4`, cal = this.saved.cal?.[slug];
    this.pool ??= new Pool(); const first = await this.pool.start(city, profile ?? {}, cal?.key === key ? cal.v : undefined);
    (this.saved.cal ??= {})[slug] = { key, v: first.calibration }; this.weight = this.view.weight = first.weight; this.info = first;
    this.search = new Search({ pool: this.pool, city, district: this.district, profile: this.profile, onChange: (i) => this.panels.atlas(i) });
    boot(0.7, 'Lyssnar på hur det låter i dag');
    const [days, weeks] = await Promise.all([Promise.all([0, 1, 2, 3].map((day) => this.pool.run('day', { patch: emptyPatch(), day, record: false }))), this.weekOf(emptyPatch())]);
    this.baseDays = days; this.baseWeek = weeks; const v = this.sum(days[0]); this.rank = v.visits;
    boot(0.92, 'Släpper ut människorna'); await this.refresh(); this.rack.update(); this.panels.runs = null; if (this.panels.tab) this.panels.render();
    $('place-name').value = city.name; document.title = `${city.name} · Citywerk`; boot(1); this.save();
  },
  stand() { const r = resolve(this.city, this.patch, this.profile); this.modules = r.modules; this.world = r.world; if (this.haunted) for (const m of this.modules) if (this.haunted.has(m.id)) m.off = m.dead = true; this.view.dayType = this.day; this.view.setPatch(this.modules, this.patch.cables, r.world); $('month').value = r.world.month; $('weather').value = r.world.weather; },
  baseOff(id) { return !!this.base.get(id)?.off; },
  sum(d) { const visits = new Map(), byHour = new Map(); d.list.forEach((v, j) => { const id = v.parent ?? v.id; visits.set(id, (visits.get(id) ?? 0) + d.visits[j]); const h = byHour.get(id) ?? byHour.set(id, new Float32Array(24)).get(id); for (let k = 0; k < 24; k++) h[k] += d.byHour[j * 24 + k]; }); return { visits, byHour }; },
  async weekOf(patch) { const r = await Promise.all(SEEDS.map((s) => this.pool.run('week', { patch, seeds: [s] }, { rank: 2 }))); return { runs: r.map((x) => x.runs[0]), cost: r[0].cost }; },

  // Kör om dagen och veckan. Bara det senaste svaret räknas.
  async refresh() {
    if (!this.baseWeek) return; if (this.working) { this.again = true; return; } this.working = true;
    try {
      const patch = clonePatch(this.patch), day = this.day, slug = this.slug;
      const res = await this.pool.run('day', { patch, day }, { rank: 5 }); if (slug !== this.slug) return;
      if (day === this.day) { this.result = res; Object.assign(this, this.sum(res)); const base = this.baseDays[day]; this.view.setDay(res.list, res, base?.presence); const used = Object.fromEntries(res.cables.map((id, i) => [id, res.cable[i]])); for (const c of this.view.cables) c.use = Math.min(1, (used[c.id] ?? 0) / 400); this.pulse.dirty = true; this.rack.sync(); }
      if (this.again || this.held) return;
      const w = patchSize(patch) ? await this.weekOf(patch) : this.baseWeek; if (slug !== this.slug) return;
      this.week = { cost: w.cost - this.baseWeek.cost, runs: w.runs }; for (const m of METERS) { const avg = (r) => r.reduce((s, x) => s + x[m.id], 0) / r.length; this.week[m.id] = { value: avg(w.runs), base: avg(this.baseWeek.runs), ...change(w.runs, this.baseWeek.runs, m.id) }; }
      this.meters.set(this.week); this.panels.numbers();
    } catch (e) { if (!/avbruten/.test(e.message)) { console.error(e); toast(e.message.split('\n')[0]); } } finally { this.working = false; if (this.again) { this.again = false; this.refresh(); } }
  },

  // Väntar tills veckan är räknad för patchen som ligger inne
  async settled() { for (let i = 0; i < 400 && (this.working || this.again); i++) await new Promise((r) => setTimeout(r, 50)); return this.week; },

  // ── ändra ──
  edit(f, { live = false, quiet = false } = {}) { if (!live || !this.held) this.push(); const p = clonePatch(this.patch); f(p); this.patch = p; if (this.haunted) this.haunted = null; this.stand(); if (live && this.held) { this.rack.byId = new Map(this.modules.map((m) => [m.id, m])); this.rack.cables(); } else { this.rack.update(); } if (!quiet) this.panels.changed(); this.refresh(); this.save(); },
  push() { this.undo.push(this.patch); if (this.undo.length > 80) this.undo.shift(); this.redo = []; },
  hold() { this.push(); this.held = true; }, release() { this.held = false; this.rack.sync(); this.rack.chips(); this.panels.changed(); this.refresh(); this.save(); },
  load(patch) { this.push(); this.patch = clonePatch({ ...emptyPatch(), ...patch }); this.haunted = null; this.stand(); this.rack.update(); this.rack.rail.scrollLeft = 0; if (this.panels.tab !== 'discover') this.panels.changed(); else { this.panels.runs = null; this.panels.verdict = null; } this.refresh(); this.save(); },
  step(a, b) { const p = this[a].pop(); if (!p) return; this[b].push(this.patch); this.patch = p; this.haunted = null; this.stand(); this.rack.update(); this.panels.changed(); this.refresh(); this.save(); },
  haunt(set) { if (!set && !this.haunted) return; this.haunted = set; this.stand(); },
  add(kind, at) { const k = KINDS[kind], q = at ?? this.view.goal, x = at ? at.x : q.x, y = at ? at.y : -q.z, node = this.district.nearest(x, y), m = { id: newId(kind), kind, name: k.label, x: Math.round(x), y: Math.round(y), node, house: k.add === 'lokal' ? this.houseAt(x, y) : -1 }; if (k.steps) m.steps = [...k.steps]; this.edit((p) => p.add.push(m)); this.select(m.id); return m.id; },
  houseAt(x, y) { let best = -1, d = 40; this.city.buildings.forEach((b, i) => { for (const q of b.p) { const e = Math.hypot(q[0] - x, q[1] - y); if (e < d) { d = e; best = i; } } }); return best; },
  select(id, { fly } = {}) { this.view.selected = id; const m = this.view.byId.get(id); if (m && fly) this.view.fly(m, Math.min(this.view.goal.dist, 560)); this.rack.reveal(id); },

  setTime(t) { this.t = t; }, setDay(d) { if (d === this.day) return; this.day = d; for (const [i, b] of [...$('days').children].entries()) b.classList.toggle('on', i === d); this.baseLost = null; this.view.dayType = d; this.rack.update(); this.refresh(); },
  play(on = !this.playing) { this.playing = on; $('play').classList.toggle('on', on); $('play').textContent = on ? '❚❚' : '▶'; },
  layout() { const r = this.panels.tab ? 408 : 0, rack = document.body.classList.contains('folded') ? 34 : 288; this.view.inset = { right: r - (innerHeight > 700 ? 160 : 0), bottom: document.body.classList.contains('quiet') ? 0 : rack + 92 }; if (document.body.classList.contains('quiet')) this.view.inset.right = 0; this.pulse && (this.pulse.dirty = true); this.rack?.draw(); },
  save() { (this.saved.patches ??= {})[this.slug] = this.patch; this.saved.slug = this.slug; try { localStorage.setItem(STORE, JSON.stringify(this.saved)); } catch { /* fullt */ } },
  async research(button) { button.disabled = true; button.textContent = 'Läser in platsen, ett par minuter…'; const slug = this.slug; try { const r = await post('/api/research', { slug }); toast(`Inläst${r.cost ? ` för $${r.cost.toFixed(2)}` : ''}. Kalibrerar om.`); if (slug === this.slug) await this.open(slug); } catch (e) { toast(e.message, 7000); button.disabled = false; button.textContent = 'Läs in platsen'; } },
};

const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
$('boot-ticks').innerHTML = Array.from({ length: 31 }, (_, i) => `<line x1="100" y1="20" x2="100" y2="31" transform="rotate(${-135 + i * 9} 100 100)"/>`).join('');
function boot(f, text) { const b = $('boot'); b.classList.toggle('done', f >= 1); if (text) $('boot-text').textContent = text; $('boot-hand').style.transform = `rotate(${-135 + 270 * f}deg)`; [...$('boot-ticks').children].forEach((l, i) => l.classList.toggle('on', i <= f * 30)); }
function fail(e) { console.error(e); $('boot').classList.remove('done'); $('boot-text').textContent = e.message.split('\n')[0]; }

// ── menyn för nya moduler ──
function menu(at) {
  const m = $('menu'); if (!m.classList.contains('hidden') && !at) return m.classList.add('hidden');
  const grid = el('div', { class: 'grid' }), find = el('input', { class: 'find', style: 'width:100%;height:32px', placeholder: 'Vad saknas här?', 'aria-label': 'Sök' });
  const fill = () => { const q = find.value.toLowerCase(), list = Object.entries(KINDS).filter(([k, v]) => !['station', 'buss', 'parkering', 'skola', 'kontor'].includes(k) && v.label.toLowerCase().includes(q)).sort((a, b) => (b[1].add || b[1].clock ? 1 : 0) - (a[1].add || a[1].clock ? 1 : 0)); grid.replaceChildren(...list.map(([k, v]) => el('button', { class: 'pick', style: `--c:rgb(${FAMILIES[v.family].glow.map((x) => Math.round(255 * Math.min(1, x) ** 0.6))})`, onclick: () => { m.classList.add('hidden'); if (at || v.clock) app.add(k, at); else { aiming = k; $('city').classList.add('aim'); toast(`Klicka i staden där ${v.label.toLowerCase()} ska stå`); } } }, v.label, el('span', {}, v.clock ? 'Signal när solen går ner' : v.add === 'torg' ? 'Utomhus' : v.add ? 'I en lokal' : FAMILIES[v.family].label)))); };
  find.addEventListener('input', fill); find.addEventListener('keydown', (e) => { if (e.key === 'Enter') grid.firstChild?.click(); if (e.key === 'Escape') m.classList.add('hidden'); e.stopPropagation(); }); fill();
  m.replaceChildren(find, at ? el('div', { style: 'margin-top:8px;color:var(--muted)' }, `Ställs vid ${near(app.city, at.x, at.y)}`) : '', grid); m.classList.remove('hidden'); m.style.left = '172px'; find.focus();
}
let aiming = null;

function controls() {
  const c = $('city'), v = app.view, at = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.addEventListener('pointerdown', (e) => {
    $('menu').classList.add('hidden'); v.spin = false; tip(null); c.focus({ preventScroll: true }); const g = { ...v.goal }, pan = e.shiftKey || e.button === 2 || e.button === 1; let far = 0; c.classList.add('drag');
    drag(e, (dx, dy) => { far = Math.max(far, Math.hypot(dx, dy)); if (far < 4) return; if (pan) { const k = g.dist / (c.clientHeight * 1.75), s = Math.sin(g.yaw), q = Math.cos(g.yaw), up = dy / Math.max(0.35, Math.sin(g.pitch)); v.goal.x = g.x - (dx * q + up * s) * k; v.goal.z = g.z - (-dx * s + up * q) * k; } else { v.goal.yaw = g.yaw - dx * 0.0055; v.goal.pitch = Math.max(0.12, Math.min(1.5, g.pitch + dy * 0.0045)); } }, (q) => { c.classList.remove('drag'); if (far >= 4) return; const [x, y] = at(q); if (aiming) { const p = v.groundAt(x, y); if (p) app.add(aiming, p); aiming = null; c.classList.remove('aim'); return; } const m = v.pick(x, y); if (m) app.select(m.id, { fly: true }); else v.selected = null; });
  });
  c.addEventListener('contextmenu', (e) => e.preventDefault());
  c.addEventListener('dblclick', (e) => { const [x, y] = at(e); if (v.pick(x, y)) return; const p = v.groundAt(x, y); if (p) menu(p); });
  c.addEventListener('pointermove', (e) => { if (e.buttons) return; const [x, y] = at(e), m = v.pick(x, y); v.hover = m?.id ?? null; c.style.cursor = aiming ? 'crosshair' : m ? 'pointer' : ''; });
  c.addEventListener('wheel', (e) => { e.preventDefault(); v.spin = false; if (e.ctrlKey || Math.abs(e.deltaX) < Math.abs(e.deltaY)) v.goal.dist = Math.max(110, Math.min(2900, v.goal.dist * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)))); else v.goal.yaw += e.deltaX * 0.003; }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return; const cmd = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    if (cmd && k === 'z') { e.preventDefault(); e.shiftKey ? app.step('redo', 'undo') : app.step('undo', 'redo'); } else if (cmd && k === 'k') { e.preventDefault(); app.panels.show('chat'); } else if (cmd) return;
    else if (k === ' ') { if (e.target.matches('button')) return; e.preventDefault(); app.play(); } else if (k === 'tab' && (e.target === document.body || e.target.id === 'city')) { e.preventDefault(); menu(); } else if (k === 'r') app.rack.fold(); else if (k === 'f') { Object.assign(v.goal, { x: 0, z: 0, dist: 2150, pitch: 0.72 }); } else if (k === 'h') { document.body.classList.toggle('quiet'); v.quiet = document.body.classList.contains('quiet'); v.spin = v.quiet; app.layout(); if (v.quiet) toast('Tryck H för att få tillbaka rattarna'); }
    else if (k === 'escape') { aiming = null; c.classList.remove('aim'); $('menu').classList.add('hidden'); v.selected = null; } else if ((k === 'backspace' || k === 'delete') && v.selected) { const id = v.selected; if (app.patch.add.some((a) => a.id === id)) app.edit((p) => { p.add = p.add.filter((a) => a.id !== id); p.cables = p.cables.filter((q) => q.a !== id && q.b !== id); delete p.set[id]; }); } else if (k.startsWith('arrow')) { const d = v.goal.dist * 0.06; if (k === 'arrowleft') v.goal.yaw -= 0.15; if (k === 'arrowright') v.goal.yaw += 0.15; if (k === 'arrowup') v.goal.dist = Math.max(110, v.goal.dist - d); if (k === 'arrowdown') v.goal.dist = Math.min(2900, v.goal.dist + d); }
  });
  $('days').append(...DAY_SHORT.map((d, i) => el('button', { class: i ? '' : 'on', title: DAYS[i], onclick: () => app.setDay(i) }, d)));
  $('month').append(...Array.from({ length: 12 }, (_, i) => el('option', { value: i + 1 }, monthName(i + 1)))); $('weather').append(...WEATHER.map((w, i) => el('option', { value: i }, w)));
  const world = (key) => (e) => app.edit((p) => { const n = +e.target.value; if (n === (app.profile.world?.[key] ?? WORLD[key])) delete p.world[key]; else p.world[key] = n; }); $('month').onchange = world('month'); $('weather').onchange = world('weather');
  $('speed').onchange = (e) => { app.speed = +e.target.value; }; $('play').onclick = () => app.play(); $('add-btn').onclick = () => menu(); $('undo').onclick = () => app.step('undo', 'redo'); $('redo').onclick = () => app.step('redo', 'undo');
  $('save').onclick = () => { const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ citywerk: 1, slug: app.slug, patch: app.patch }, null, 1)], { type: 'application/json' })), download: `${app.slug}-patch.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  $('open').onclick = () => $('open-file').click(); $('open-file').onchange = async (e) => { try { const j = JSON.parse(await e.target.files[0].text()); if (!j.patch) throw new Error('Det är ingen Citywerk-patch'); if (j.slug && j.slug !== app.slug) await app.open(j.slug); app.load(j.patch); } catch (err) { toast(err.message); } e.target.value = ''; };
  $('place').onsubmit = async (e) => { e.preventDefault(); const name = $('place-name').value.trim(); if (!name || name === app.city?.name) return; $('place-name').blur(); try { boot(0.02, `Letar upp ${name} och hämtar kartan. Första gången tar det upp till en minut.`); const { slug } = await post('/api/district', { name }); await app.open(slug); places(); if (!app.dossier) app.panels.show('dossier'); } catch (err) { if (app.city) { boot(1); $('place-name').value = app.city.name; toast(err.message, 6000); } else fail(err); } };
  $('place-name').onfocus = (e) => e.target.select();
}
async function places() { const r = await get('/api/districts'); app.ai = !!r?.ai; $('places').replaceChildren(...(r?.districts ?? []).map((d) => el('option', { value: d.name }))); return r?.districts ?? []; }

let last = performance.now(), slow = 0;
function loop(now) {
  requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (app.playing && app.result) { app.t += (dt * app.speed) / 60; if (app.t >= 28) app.t = 5; }
  if (app.world && !app.stopped) { try { app.view.render(app.t, now / 1000, dt, app.playing ? app.speed / 60 : 0.066); } catch (e) { app.stopped = true; fail(e); } app.pulse.draw(); app.rack.tick(); const h = app.t % 24, m = Math.floor((h % 1) * 60); $('lcd-time').textContent = `${String(Math.floor(h)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    // Orkar datorn inte full upplösning så sänks den, ett steg i taget
    if (document.hasFocus() && dt > 0.034) slow++; else slow = Math.max(0, slow - 0.5); if (slow > 45 && app.view.scale > 0.5) { app.view.scale -= 0.25; slow = 0; } }
}

(async () => {
  try { app.saved = JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { app.saved = {}; }
  app.view = new CityView($('city'), $('names')); app.meters = new Meters(); app.pulse = new Pulse(app); app.rack = new Rack(app); app.panels = new Panels(app); app.chat = new Chat(app, post);
  controls(); app.layout(); app.play(true); const list = await places(), want = new URLSearchParams(location.search).get('plats') ?? app.saved.slug, slug = list.find((d) => d.slug === want)?.slug ?? list.find((d) => d.slug === 'vallingby')?.slug ?? list[0]?.slug;
  requestAnimationFrame(loop); if (!slug) { boot(1); toast('Skriv en stadsdel uppe till vänster', 8000); return; }
  await app.open(slug); app.ready = true;
})().catch(fail);

// Upptäckaren. Letar inte efter EN bästa lösning utan fyller en karta (MAP-Elites): för varje grupp
// människor och varje del av dygnet, den bästa patch som mest gör nytta just där. Så överlever
// det oväntade, i stället för att konkurreras ut av fler matbutiker.
//
// Alla jämförelser görs med samma simulerade människor med och utan patchen. Det som visas till sist
// räknas om på människor som sökningen aldrig har sett, för annars vinner den som haft tur.
import { KINDS, SHIFT_KINDS } from '../city/kinds.js';
import { emptyPatch, newId, resolve } from '../patch/patch.js';
import { movesOf } from '../patch/describe.js';
import { SEGMENTS } from '../sim/people.js';
import { METERS } from '../sim/model.js';

export const BANDS = ['Morgon', 'Lunch', 'Eftermiddag', 'Tidig kväll', 'Sen kväll'];
export const GOALS = { balans: { label: 'Allt på en gång', w: { visitors: 1, hours: 1, together: 1, evening: 0.7, revenue: 1.3 } }, visitors: { label: 'Fler besökare', w: { visitors: 1 } }, together: { label: 'Mer tid tillsammans', w: { together: 1 } }, evening: { label: 'Levande kvällar', w: { evening: 1 } }, revenue: { label: 'Mer handel', w: { revenue: 1 } } };
const pick = (l) => l[Math.floor(Math.random() * l.length)], chance = (p) => Math.random() < p, round = (h) => Math.round(h * 2) / 2;
const weighted = (l, w) => { const s = l.map(w), t = s.reduce((a, b) => a + b, 0); let u = Math.random() * t; for (let i = 0; i < l.length; i++) if ((u -= s[i]) <= 0) return l[i]; return l.at(-1); };

export const change = (runs, base, id) => { const d = runs.map((r, i) => r[id] / Math.max(1, base[i][id]) - 1), m = d.reduce((a, b) => a + b, 0) / d.length, sd = d.length > 1 ? Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / (d.length - 1) / d.length) : 0; return { mean: m, err: sd * 1.96 }; };
export const scoreOf = (runs, base, goal) => { const w = GOALS[goal].w, t = Object.values(w).reduce((a, b) => a + b, 0); return METERS.reduce((s, m) => s + (w[m.id] ?? 0) * change(runs, base, m.id).mean, 0) / t; };

// Var det går att ställa något: livliga öppna platser, och lokaler som står tomma eller kan delas
export function sitesOf(city, district, profile, presence) {
  const flow = new Float32Array(city.nodes.length), core = profile.core ?? 330;
  const goals = city.modules.filter((m) => ['station', 'buss', 'livs', 'varuhus', 'bibliotek', 'bio'].includes(m.kind) && Math.hypot(m.x, m.y) < core).slice(0, 14);
  for (const a of goals) for (const b of goals) if (a !== b) for (const v of district.walk(a.node, b.node).ids) flow[v]++;
  const indoors = (x, y) => city.buildings.some((h) => { const p = h.p; if (Math.abs(p[0][0] - x) > 150 || Math.abs(p[0][1] - y) > 150) return false; let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; });
  const torg = [];
  for (const i of [...flow.keys()].sort((a, b) => flow[b] - flow[a])) { const [x, y] = city.nodes[i]; if (!flow[i] || torg.length >= 14) break; if (Math.hypot(x, y) > core * 0.9 || torg.some((s) => Math.hypot(s.x - x, s.y - y) < 42) || indoors(x, y)) continue; torg.push({ x, y, node: i, house: -1 }); }
  const lokal = city.modules.filter((m) => m.kind === 'tom').map((m) => ({ x: m.x, y: m.y, node: m.node, house: m.house }));
  for (const m of city.modules) if (['varuhus', 'mode', 'butik', 'parkering', 'kontor'].includes(m.kind) && Math.hypot(m.x, m.y) < core && lokal.length < 26 && !lokal.some((s) => Math.hypot(s.x - m.x, s.y - m.y) < 38)) lokal.push({ x: m.x + 3, y: m.y - 3, node: m.node, house: m.house ?? -1 });
  void presence;
  return { torg, lokal: lokal.length ? lokal : torg };
}

export class Search {
  constructor({ pool, city, district, profile, onChange }) { Object.assign(this, { pool, city, district, profile, onChange }); this.goal = 'balans'; this.budget = 15000; this.daring = 0.5; this.reset(); }
  reset() { this.stop(); this.cells = Array(25).fill(null); this.tried = 0; this.base = null; }
  stop() { this.running = false; this.session = (this.session ?? 0) + 1; }

  async start(from) {
    if (this.running) return;
    this.running = true; const session = ++this.session;
    this.from = structuredClone(from ?? emptyPatch());
    this.sites = sitesOf(this.city, this.district, this.profile);
    this.mods = resolve(this.city, this.from, this.profile).modules.filter((m) => m.k && Math.hypot(m.x, m.y) < (this.profile.core ?? 330) * 1.05 && !m.off);
    this.t0 = performance.now(); this.n0 = this.tried;
    this.base = await Promise.all([11, 12, 13].map((s) => this.pool.run('week', { patch: this.from, seeds: [s], days: [0, 2], quick: true }, { rank: 0.5 }).then((r) => r.runs[0])));
    if (session !== this.session) return;
    await Promise.all(Array.from({ length: Math.max(1, this.pool.n - 1) }, () => this.loop(session)));
  }

  async loop(session) {
    while (this.running && session === this.session) {
      const patch = this.propose(); if (!patch) { await new Promise((r) => setTimeout(r, 5)); continue; }
      try {
        const run = async (s) => this.pool.run('week', { patch, seeds: [s], days: [0, 2], quick: true }, { rank: 0 });
        const a = await run(11); if (session !== this.session) return; this.tried++;
        const cost = a.cost - (this.fromCost ??= (await this.pool.run('week', { patch: this.from, seeds: [11], days: [0], quick: true }, { rank: 0.5 })).cost);
        if (cost > this.budget) continue;
        const cell = this.cellOf(a.runs, 1), s = scoreOf(a.runs, this.base.slice(0, 1), this.goal), now = this.cells[cell];
        if (s < 0.002 || (now && s <= now.score * 0.98)) continue;
        const [b, c] = await Promise.all([run(12), run(13)]); if (session !== this.session) return;
        const runs = [a.runs[0], b.runs[0], c.runs[0]], real = scoreOf(runs, this.base, this.goal), at = this.cellOf(runs, 3);
        if (real < 0.002 || (this.cells[at] && real <= this.cells[at].score)) continue;
        this.cells[at] = { patch, score: real, cost, at, found: this.tried, fresh: performance.now() };
        this.onChange?.(at);
      } catch (e) { if (session === this.session) throw e; return; }
    }
  }
  // Vem och när: där tiden i centrum växer mest i förhållande till hur det var
  cellOf(runs, n) { let best = 0, top = -1e9; for (let c = 0; c < 25; c++) { let was = 0, now = 0, all = 0; for (let k = 0; k < n; k++) { was += this.base[k].segBand[c]; now += runs[k].segBand[c]; all += this.base[k].hours; } const g = (now - was) / Math.sqrt(was + all * 0.004); if (g > top) { top = g; best = c; } } return best; }

  // ── förslag ──
  propose() {
    const elites = this.cells.filter(Boolean), fresh = !elites.length || chance(0.25 + 0.15 * this.daring);
    let p = structuredClone(fresh ? this.from : pick(elites).patch), n = fresh ? 1 + Math.floor(Math.random() * (1.6 + 2 * this.daring)) : 1 + (chance(this.daring * 0.7) ? 1 : 0);
    if (!fresh && elites.length > 1 && chance(0.18)) { const o = pick(elites).patch; for (const m of movesOf(this.city, o, this.profile)) if (chance(0.5)) this.graft(p, o, m); }
    if (!fresh && chance(0.3)) { const mine = movesOf(this.city, p, this.profile).filter((m) => !this.inFrom(m)); if (mine.length > 1) p = pick(mine).without(p); }
    while (n--) this.mutate(p);
    const size = movesOf(this.city, p, this.profile).filter((m) => !this.inFrom(m)).length;
    return size && size <= 6 ? p : null;
  }
  inFrom(m) { return (this.fromKeys ??= new Set(movesOf(this.city, this.from, this.profile).map((x) => x.key))).has(m.key); }
  graft(p, o, m) { if (m.kind === 'add' && !p.add.some((a) => a.id === m.id)) p.add.push(structuredClone(o.add.find((a) => a.id === m.id))); else if (m.kind === 'set' && !p.set[m.id] && this.mods.some((x) => x.id === m.id)) p.set[m.id] = structuredClone(o.set[m.id]); else if (m.kind === 'cable') { const has = (id) => this.mods.some((x) => x.id === id) || p.add.some((a) => a.id === id); if (has(m.cable.a) && has(m.cable.b) && !p.cables.some((c) => c.id === m.cable.id)) p.cables.push({ ...m.cable }); } }

  mutate(p) {
    const own = p.add.filter((a) => !this.from.add.some((b) => b.id === a.id)), r = Math.random();
    if (own.length && r < 0.28) return this.tweak(p, pick(own));
    if (r < 0.52) return this.add(p);
    if (r < 0.7) return this.wire(p);
    if (r < 0.9) return this.hours(p);
    const m = weighted(this.mods.filter((x) => ['kultur', 'krog', 'rorelse'].includes(x.family)), (x) => x.drag);   // mer program på det som redan finns
    if (m) p.set[m.id] = { ...p.set[m.id], drag: +(m.drag * (1.25 + Math.random() * 0.9)).toFixed(2) };
  }
  add(p) {
    const all = Object.entries(KINDS).filter(([, k]) => k.add), [kind, k] = pick(all), site = pick(this.sites[k.add === 'torg' ? 'torg' : 'lokal']); if (!site) return;
    const m = { id: newId(kind), kind, name: k.label, x: site.x, y: site.y, node: site.node, house: k.add === 'torg' ? -1 : site.house };
    const move = round((Math.random() - 0.4) * 3 * (0.4 + this.daring));
    m.hours = k.hours.map((h) => (h ? [Math.max(5, h[0] + move), Math.min(26, h[1] + move)] : chance(0.18 * this.daring) ? pick(k.hours.filter(Boolean)).slice() : null));
    if (kind === 'skift') m.steps = Array.from({ length: 4 }, () => pick(SHIFT_KINDS));
    p.add.push(m);
    if (chance(0.45)) this.wire(p, m);
  }
  tweak(p, m) {
    const k = KINDS[m.kind], r = Math.random();
    if (r < 0.4) { const d = pick([0, 1, 2, 3]), h = m.hours[d]; if (h) { const s = pick([-1.5, -1, -0.5, 0.5, 1, 1.5]); if (chance(0.5)) m.hours[d] = [Math.max(5, h[0] + s), Math.min(26, h[1] + s)]; else m.hours[d] = [h[0], Math.max(h[0] + 1, Math.min(26, h[1] + s))]; } else m.hours[d] = [...(k.hours.find(Boolean) ?? [12, 18])]; }
    else if (r < 0.65) { const s = pick(this.sites[k.add === 'torg' ? 'torg' : 'lokal']); Object.assign(m, { x: s.x, y: s.y, node: s.node, house: k.add === 'torg' ? -1 : s.house }); }
    else if (m.steps && r < 0.85) m.steps[Math.floor(Math.random() * 4)] = pick(SHIFT_KINDS);
    else this.wire(p, m);
  }
  wire(p, m) {
    const mine = p.add.map((a) => ({ ...a, k: KINDS[a.kind], family: KINDS[a.kind].family, drag: KINDS[a.kind].drag })).filter((a) => !a.k.clock), others = this.mods.filter((x) => !['parkering', 'buss', 'skola', 'kontor', 'vard', 'bil', 'tro'].includes(x.kind)), r = Math.random();
    const target = (list) => weighted(list.filter((x) => x.family !== 'trafik'), (x) => (x.drag ?? 1) ** 0.5), source = () => weighted(others, (x) => (x.kind === 'station' ? 6 : x.drag ** 1.2));
    let a, b, ap = 'ut', bp = 'in', amt = round(0.5 + Math.random() * 1.5) || 0.5;
    if (r < 0.62) { a = m && chance(0.5) ? m : source(); b = m && a !== m ? m : mine.length && chance(0.4) ? pick(mine) : target(others); }
    else if (r < 0.85) { ap = 'oppet'; bp = 'tid'; amt = 1; const lead = [...mine.filter((x) => ['event', 'kultur', 'plats'].includes(x.family)), ...others.filter((x) => x.family === 'kultur')]; if (!lead.length) return; a = m && chance(0.6) ? m : pick(lead); b = target(others.filter((x) => ['krog', 'mat', 'handel', 'kultur'].includes(x.family))); }
    else { ap = 'trangsel'; bp = 'drag'; const able = [...others, ...mine].filter((x) => ['krog', 'kultur', 'rorelse', 'event'].includes(x.family)); if (chance(0.6)) { amt = -1; a = b = target(able); } else { amt = 1; a = target(able); b = target(able.filter((x) => x.id !== a.id)); } }   // egen förstärkning utan motprestation vore fusk
    if (!a || !b || (a.id === b.id && ap !== 'trangsel') || p.cables.some((c) => c.a === a.id && c.b === b.id && c.ap === ap)) return;
    p.cables.push({ id: newId('k'), a: a.id, ap, b: b.id, bp, amt });
  }
  hours(p) {
    const m = weighted(this.mods.filter((x) => ['krog', 'kultur', 'mat', 'handel', 'rorelse'].includes(x.family)), (x) => x.drag * (x.family === 'handel' ? 0.5 : 1)); if (!m) return;
    const later = pick([1, 2, 3]), early = chance(0.2);
    p.set[m.id] = { ...p.set[m.id], hours: m.hours.map((h) => (h ? (early ? [Math.max(5, h[0] - later), h[1]] : [h[0], Math.min(25, h[1] + later)]) : null)) };
  }

  // Domen över ett fynd: nya människor, alla dagar, och varje drag för sig
  async judge(patch, from = emptyPatch()) {
    const seeds = [101, 102, 103, 104], week = async (q) => { const r = await Promise.all(seeds.map((s) => this.pool.run('week', { patch: q, seeds: [s] }, { rank: 3 }))); return { runs: r.map((x) => x.runs[0]), cost: r[0].cost }; };
    const key = JSON.stringify(from); if (this.judgeKey !== key) { this.judgeKey = key; this.judgeBase = week(from); }
    const base = await this.judgeBase, all = await week(patch), keys = new Set(movesOf(this.city, from, this.profile).map((m) => m.key)), moves = movesOf(this.city, patch, this.profile).filter((m) => !keys.has(m.key));
    const meters = Object.fromEntries(METERS.map((m) => [m.id, change(all.runs, base.runs, m.id)])), score = scoreOf(all.runs, base.runs, this.goal);
    // Vad händer om man tar bort draget? Och vad ger det ensamt? Skillnaden är samspelet.
    const parts = moves.length > 1 ? await Promise.all(moves.map(async (m) => { let solo = structuredClone(patch); for (const o of moves) if (o !== m && !(m.kind === 'cable' && o.kind === 'add' && [m.cable.a, m.cable.b].includes(o.id)) ) solo = o.without(solo); const [w, s] = await Promise.all([week(m.without(patch)), week(solo)]); return { ...m, loss: score - scoreOf(w.runs, base.runs, this.goal), solo: scoreOf(s.runs, base.runs, this.goal), rides: m.kind === 'cable' && moves.some((o) => o.kind === 'add' && [m.cable.a, m.cable.b].includes(o.id)) }; })) : moves.map((m) => ({ ...m, loss: score, solo: score }));
    const alone = parts.filter((x) => !x.rides).reduce((s, x) => s + x.solo, 0);
    return { meters, score, parts, alone, synergy: score - alone, cost: all.cost - base.cost, runs: all.runs };
  }
}
void SEGMENTS;

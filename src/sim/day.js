// En dag i stadsdelen. Händelsestyrd: ingen flyttas ett steg i taget, utan varje beslut tas när det
// inträffar, med det folkliv som råder just då. Vem som går var och när blir en lista som både
// mätarna och bilden läser.
//
// Slumpen hör till personen och beslutet, inte till ordningen. Samma person har samma tur i alla
// patchar, så skillnaden mellan två körningar är patchens och inte tärningens.
import { NEEDS } from '../city/kinds.js';
import { WALK } from '../city/district.js';
import { voices } from '../patch/patch.js';
import { CAR, GATE, HOME, SEGMENTS, hash, rand } from './people.js';
import { darkness, sunAt, TEMP } from './sun.js';
import { ACCESS, ELSEWHERE, rulesOf } from './params.js';

const N = NEEDS.length, T0 = 5, SLOTS = 138;   // tiominutersrutor från 05:00 till 04:00
const slotOf = (t) => Math.max(0, Math.min(SLOTS - 1, Math.floor((t - T0) * 6)));
const GUMBEL = Float32Array.from({ length: 65536 }, (_, i) => -Math.log(-Math.log((hash(i, 77) + 0.5) / 4294967296)));
const OUTSIDE = new Set(['event', 'plats']);

export function compile(district, resolved, profile, { rules, u0 = 0, reputation = 1, full = null } = {}) {
  const { world } = resolved, city = district.city, R = rulesOf(rules);
  const list = voices(resolved.modules).filter((m) => !m.off && (m.k.family !== 'trafik') && !m.k.clock);
  const V = list.length, dist = list.map((m) => district.field(m.node).dist);
  const lots = resolved.modules.filter((m) => m.kind === 'parkering' && !m.off);
  const lotDist = lots.map((m) => district.field(m.node).dist);
  const lnA = new Float32Array(V), match = new Float32Array(V * N), price = new Float32Array(V), cap = new Float32Array(V), dwell = new Float32Array(V), amb = new Float32Array(V), light = new Float32Array(V), out = new Uint8Array(V), core = new Uint8Array(V);
  const cell = new Int32Array(V), cells = new Map();
  const temp = TEMP[world.month - 1], wet = world.weather;
  const places = list.filter((m) => m.comfort > 0.05 || m.light > 0.05);
  const empties = resolved.modules.filter((m) => m.empty || (m.off && m.k && m.k.family !== 'trafik'));
  list.forEach((m, j) => {
    out[j] = OUTSIDE.has(m.k.family) ? 1 : 0;
    let c = Math.min(0.5, city.benches.filter((b) => (b[0] - m.x) ** 2 + (b[1] - m.y) ** 2 < 2500).length * 0.08), l = 0;
    for (const p of places) { const d = Math.hypot(p.x - m.x, p.y - m.y); if (d < 90) { const f = 1 - d / 120; c += p.comfort * f; l = Math.max(l, p.light * f); } }
    amb[j] = Math.min(1.3, c); light[j] = Math.min(0.9, l);
    let gone = 0, around = 0;
    for (const o of empties) if (Math.hypot(o.x - m.x, o.y - m.y) < 60) gone++;
    for (const o of list) if (o !== m && Math.hypot(o.x - m.x, o.y - m.y) < 60) around++;
    const outdoors = out[j] ? Math.min(0.2, (temp - 14) * 0.045) - (wet === 1 ? 1.3 : wet === 2 ? 0.7 : 0) : 0;
    lnA[j] = Math.log(Math.max(0.02, m.drag)) + 0.25 * amb[j] + outdoors - (R.vacancy * gone) / Math.max(4, gone + around);
    NEEDS.forEach((n, i) => { const v = m.k.needs[n] ?? 0; match[j * N + i] = v; });
    price[j] = Math.log(Math.max(0.2, m.price)) * 1.15; cap[j] = Math.max(1, m.cap); dwell[j] = m.dwell;
    core[j] = Math.hypot(m.x, m.y) < profile.core ? 1 : 0;
    const key = `${Math.floor(m.x / 60)},${Math.floor(m.y / 60)}`;
    if (!cells.has(key)) cells.set(key, cells.size);
    cell[j] = cells.get(key);
  });
  const nearCells = [...cells.keys()].map((k) => { const [x, y] = k.split(',').map(Number), l = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = cells.get(`${x + a},${y + b}`); if (c !== undefined) l.push(c); } return l; });
  // hur gärna varje grupp slinker in på ett ställe utan att ha tänkt på det
  const whim = SEGMENTS.map((s) => Float32Array.from({ length: V }, (_, j) => { let q = 0; for (let n = 0; n < N; n++) q += match[j * N + n] * s.mix[n]; return q; }));
  // kablarna: en kabel till eller från en skiftlokal gäller den som råkar ha passet
  const index = new Map();
  list.forEach((m, j) => { for (const id of [m.id, m.parent]) if (id) (index.get(id) ?? index.set(id, []).get(id)).push(j); });
  const byId = new Map(resolved.modules.map((m) => [m.id, m]));
  const live = resolved.cables.filter((c) => byId.has(c.a) && byId.has(c.b) && !byId.get(c.a).off && !byId.get(c.b).off);
  const doors = new Map(), handoffs = new Map(), mods = Array.from({ length: V }, () => null), gates = Array.from({ length: V }, () => null);
  live.forEach((c, ci) => {
    c.ci = ci;
    const from = index.get(c.a) ?? [], to = index.get(c.b) ?? [];
    if (c.ap === 'ut') for (const a of from) for (const b of to) if (a !== b) (handoffs.get(a) ?? handoffs.set(a, []).get(a)).push([b, c.amt * R.handoff, ci]);
    if (c.ap === 'ut' && byId.get(c.a).k?.family === 'trafik') doors.set(byId.get(c.a).node, c.a);   // de som kommer den vägen
    if (c.ap === 'ut' && byId.get(c.a).k?.family === 'trafik') for (const b of to) (handoffs.get(c.a) ?? handoffs.set(c.a, []).get(c.a)).push([b, c.amt * R.handoff * R.passing, ci]);
    if (c.ap === 'trangsel') for (const b of to) (mods[b] ??= []).push([from, c.amt * R.modulate]);
    if (c.ap === 'oppet') for (const b of to) (gates[b] ??= []).push(byId.get(c.a));
  });
  full ??= list.reduce((s, m, j) => s + (core[j] ? Math.min(3, m.drag) : 0), 0) || 1;
  return { full, district, city, profile, world, R, list, V, dist, lots, lotDist, lnA, match, price, cap, dwell, amb, light, out, core, cell, cellCount: cells.size, nearCells, whim, handoffs, doors, mods, gates, live, u0, reputation, temp, wet, rows: new Map(), resolved };
}

// Minuter till stängning för varje modul och tiominutersruta. 0 är stängt.
function schedule(M, day) {
  const open = new Int16Array(M.V * SLOTS), buzz = new Float32Array(SLOTS);
  M.list.forEach((m, j) => {
    const spans = [m.hours[day], ...(M.gates[j] ?? []).map((g) => (g.steps ? null : g.hours[day]))].filter(Boolean);
    const on = new Uint8Array(SLOTS + 1);
    for (const [a, b] of spans) for (let s = Math.max(0, Math.round((a - T0) * 6)); s < Math.min(SLOTS, Math.round((b - T0) * 6)); s++) on[s] = 1;
    for (let s = SLOTS - 1, left = 0; s >= 0; s--) { left = on[s] ? left + 10 : 0; open[j * SLOTS + s] = left; if (on[s] && M.core[j]) buzz[s] += Math.min(3, m.drag); }
  });
  return { open, buzz: buzz.map((b) => Math.log(0.12 + b / M.full)) };   // mot allt som finns i dag, så att en ny modul lägger till och en stängd drar ifrån
}

export function runDay(M, pop, day, { record = false } = {}) {
  const { V, dist, lnA, match, price, cap, dwell, amb, light, core, cell, nearCells, whim, handoffs, mods, R, profile } = M;
  const { open, buzz } = schedule(M, day), W = pop.weight, seedOf = pop.seed * 15485863 + day * 1299709;
  const occ = new Float32Array(V), life = new Float32Array(M.cellCount), parked = new Float32Array(M.lots.length), vh = Uint32Array.from(M.list, (m) => m.hash & 65535);
  const gloom = Float32Array.from({ length: SLOTS }, (_, s) => darkness(sunAt(M.city.lat, M.city.lon, M.world.month, T0 + (s + 0.5) / 6).alt));
  const sky = (M.wet === 1 ? 0.4 : M.wet === 2 ? 0.3 : 0) + Math.max(0, (2 - M.temp) * 0.03);
  const u0 = M.u0 + M.world.rival + sky - R.reputation * Math.log(Math.max(0.15, M.reputation));
  const else_ = NEEDS.map((n) => ELSEWHERE[n]);

  const res = {
    visits: new Float32Array(V), sales: new Float32Array(V), byHour: new Float32Array(V * 24), presence: new Float32Array(SLOTS), segBand: new Float32Array(25), closed: new Float32Array(N * 24), fear: new Float32Array(N * 24), turned: new Float32Array(V),
    cable: new Float32Array(M.live.length), visitors: 0, hours: 0, together: 0, evening: 0, revenue: 0, stops: 0, trips: 0, multi: 0, lotPeak: new Float32Array(M.lots.length), lotUse: new Float32Array(M.lots.length * SLOTS),
  };
  const seen = new Uint8Array(pop.size), late = new Uint8Array(pop.size);
  const legs = [], stays = [];

  // händelsekö
  let hk = new Float64Array(4096), hv = new Int32Array(4096), hn = 0;
  const evA = [], evV = [];
  const push = (t, e) => { if (hn === hk.length) { const a = new Float64Array(hn * 2), b = new Int32Array(hn * 2); a.set(hk); b.set(hv); hk = a; hv = b; } let i = hn++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= t) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = t; hv[i] = e; };
  const pop1 = () => { const e = hv[0], lk = hk[--hn], lv = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= lk) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = lk; hv[i] = lv; return e; };
  const later = (t, a, v) => { evA.push(a); evV.push(v); push(t, evA.length - 1); };

  // var och en ute på tur
  const busy = new Uint8Array(pop.size), began = new Float32Array(pop.size), origin = new Int32Array(pop.size), lot = new Int16Array(pop.size).fill(-1), count = new Uint8Array(pop.size), step = new Uint16Array(pop.size), got = new Int32Array(pop.size), last = Array(pop.size), via = Array(pop.size).fill(null), arrive = new Float32Array(pop.size), dest = new Int32Array(pop.size), spanEnd = new Float32Array(pop.size);

  const row = (node) => { let r = M.rows.get(node); if (!r) { r = new Float32Array(V); for (let j = 0; j < V; j++) r[j] = dist[j][node] / WALK; M.rows.set(node, r); } return r; };
  let L = 0, best = -1, Lclosed = 0, Lcalm = 0;

  // Vart? Poäng för varje modul: lockelse, avstånd, folkliv, mörker, pris, kablar. Ger summan (hur
  // bra hela utbudet är) och det val den här personen gör just nu.
  function look(i, t, node, need, home, src) {
    const s = pop.seg[i], S = SEGMENTS[s], beta = S.beta * R.distance, from = row(node), back = home >= 0 ? row(home) : null;
    const base = home >= 0 ? M.district.field(home).dist[node] / WALK : 0;
    const w = need >= 0 ? null : whim[s], hs = hash(seedOf + i, step[i]++), wires = src === null ? null : handoffs.get(src), done = got[i], tried = last[i];
    const left = S.budget * 1.4 - (busy[i] ? (t - began[i]) * 60 : 0);
    let sum = 0, all = 0, calm = 0, top = -1e9;
    best = -1;
    for (let j = 0; j < V; j++) {
      const walk = from[j];
      if (walk > 26) continue;
      let q = w ? w[j] : match[j * N + need], push2 = 0;
      if (wires) for (const c of wires) if (c[0] === j) push2 += c[1];
      if (push2 > 0 && q < 0.12) q = 0.12;
      if (q < 0.04) continue;
      if (tried && tried.includes(j)) continue;
      if (w && done && q > 0.02) { let k = 0, m = 0; for (let n = 0; n < N; n++) { const v = match[j * N + n] * S.mix[n]; m += v; if (done & (1 << n)) k += v; } q -= 0.75 * k; if (q < 0.02 && push2 <= 0) continue; if (q < 0.03) q = 0.03; }
      const ta = t + walk / 60, sl = slotOf(ta), till = open[j * SLOTS + sl], r = occ[j] / cap[j];
      let v = lnA[j] + Math.log(q) - beta * (back ? walk + back[j] - base : walk) - S.price * price[j] + push2;
      v += R.crowd * Math.min(r, 0.7) - (r > 0.85 ? R.crush * (r - 0.85) * 2 : 0);
      if (mods[j]) for (const [srcs, amt] of mods[j]) { let f = 0; for (const a of srcs) f = Math.max(f, occ[a] / cap[a]); v += amt > 0 ? amt * Math.min(1.2, f) : -amt * (1 - Math.min(1, f * 1.6)) * 0.8; }
      let near = 0;
      for (const c of nearCells[cell[j]]) near += life[c];
      const dread = R.fear * S.night * gloom[sl] * Math.exp(-near / R.eyes) * (1 - light[j]);
      const e = Math.exp(v), ed = e * Math.exp(-dread);
      all += ed;
      if (till < Math.min(10, dwell[j] * 0.5) || walk + Math.min(10, dwell[j] * 0.5) > left) continue;
      sum += ed; calm += e;
      const g = v - dread + GUMBEL[(hs + vh[j] * 31) & 65535];
      if (g > top) { top = g; best = j; }
    }
    L = Math.log(sum + 1e-9); Lclosed = Math.log(all + 1e-9); Lcalm = Math.log(calm + 1e-9);
  }

  const go = (i, t, node, j, src) => {
    via[i] = src;
    const w = row(node)[j];
    if (record) legs.push(t, t + w / 60, i, node, M.list[j].node, j);
    dest[i] = j;
    later(t + w / 60, i, 1);
  };
  const home = (i, t, node) => {
    const goal = lot[i] >= 0 ? M.lots[lot[i]].node : pop.mode[i] === HOME || pop.mode[i] === 1 ? pop.node[i] : pop.gate[i], d = M.district.field(goal).dist[node] / WALK;
    if (record && d > 0.05) legs.push(t, t + d / 60, i, node, goal, -1);
    if (lot[i] >= 0) { const k = lot[i]; parked[k] -= W; for (let s = slotOf(began[i]); s <= slotOf(t + d / 60); s++) res.lotUse[k * SLOTS + s] += W; lot[i] = -1; }
    if (count[i]) { res.trips += W; res.stops += count[i] * W; if (count[i] > 1) res.multi += W; }
    busy[i] = 0; last[i] = null; count[i] = 0; got[i] = 0;
  };

  let pi = 0;
  const plan = pop.plans[day];
  const sig = (x) => 1 / (1 + Math.exp(-x));
  while (pi < plan.length || hn) {
    if (pi < plan.length && (!hn || plan[pi][0] <= hk[0])) {
      // ── ett tillfälle ──
      const [t, i, need, kind] = plan[pi++];
      if (busy[i]) continue;
      const S = SEGMENTS[pop.seg[i]];
      let node = pop.node[i], access = pop.mode[i] === HOME ? ACCESS.home : 0;
      if (kind === 0) {
        if (pop.mode[i] === GATE) access = ACCESS.gate;
        if (pop.mode[i] === CAR) {   // välj parkering: nära, billig, inte full
          let bv = -1e9, bk = -1;
          for (let k = 0; k < M.lots.length; k++) { const f = parked[k] / M.lots[k].cap; if (f >= 1) continue; const c = M.lotDist[k], v = -R.fee * M.lots[k].fee * 1.2 - (f > 0.85 ? (R.search * (f - 0.85)) / 0.15 : 0) - (c[M.district.mid] / WALK) * 0.16 + Math.log(M.lots[k].cap) * 0.15 + 0.5 * GUMBEL[(hash(seedOf + i, 900) + k * 977) & 65535]; if (v > bv) { bv = v; bk = k; } }
          if (bk < 0) continue;
          lot[i] = bk; node = M.lots[bk].node; access = ACCESS.car - Math.min(0, bv - 0.6) * 0.6;
        }
        const door = M.doors.get(node) ?? null;
        look(i, t, node, need, -1, door);
        const s = slotOf(t + 0.15), feel = u0 + else_[need] + access - R.bundle * buzz[s], u = rand(seedOf + i, 5000 + step[i]);
        const h = Math.floor(t) % 24;
        if (best < 0 || u > sig(R.choice * L - feel)) {
          // Hade det blivit av om allt varit öppet? Eller om det inte känts mörkt och tomt?
          if (u < sig(R.choice * Lclosed - (u0 + else_[need] + access))) res.closed[need * 24 + h] += W;
          else if (u < sig(R.choice * Lcalm - feel)) res.fear[need * 24 + h] += W;
          lot[i] = -1;
          continue;
        }
        if (lot[i] >= 0) { parked[lot[i]] += W; res.lotPeak[lot[i]] = Math.max(res.lotPeak[lot[i]], parked[lot[i]]); }
        busy[i] = 1; began[i] = t; origin[i] = node; last[i] = [];
        go(i, t, node, best, door);
      } else {
        // ── på väg förbi: till jobbet, hem från stationen, hem från skolan ──
        const start = kind === 1 ? pop.node[i] : kind === 2 ? pop.gate[i] : pop.school[i], goal = kind === 1 ? pop.gate[i] : pop.node[i];
        busy[i] = 1; began[i] = t; last[i] = []; origin[i] = start;
        const src = M.doors.get(start) ?? null;
        look(i, t, start, -1, goal, src);
        const hurry = kind === 1 ? 2.6 : kind === 3 ? 0.35 : 0.75;
        if (best >= 0 && rand(seedOf + i, 7000 + step[i]) < sig(R.choice * L - (M.u0 * 0.55 + hurry + ACCESS.pass + M.world.rival * 0.5) + R.bundle * 0.5 * buzz[slotOf(t)])) go(i, t, start, best, src);
        else { const d = M.district.field(goal).dist[start] / WALK; if (record) legs.push(t, t + d / 60, i, start, goal, -1); busy[i] = 0; last[i] = null; }
      }
      continue;
    }
    const t = hk[0], e = pop1(), i = evA[e], j = dest[i], m = M.list[j], S = SEGMENTS[pop.seg[i]];
    if (evV[e] === 1) {
      // ── framme ──
      const till = open[j * SLOTS + slotOf(t)];
      last[i].push(j);
      // En simulerad person är flera riktiga. Är stället mindre än så släpps hen in ibland, så att snittet stämmer
      const room = cap[j] * 1.2, full = occ[j] + W > room && (occ[j] > 0 || rand(seedOf + i, 8500 + step[i]) > room / W);
      if (till <= 0 || full) { res.turned[j] += W; if (last[i].length > 3) { home(i, t, m.node); continue; } look(i, t, m.node, -1, -1, null); if (best >= 0 && rand(seedOf + i, 8000 + step[i]) < sig(R.choice * L + 1.2)) go(i, t, m.node, best, null); else home(i, t, m.node); continue; }
      const z = Math.sqrt(-2 * Math.log(rand(seedOf + i, 9000 + step[i]) + 1e-9)) * Math.cos(6.283 * rand(seedOf + i, 9500 + step[i]));
      const stay = Math.min(till + 3, dwell[j] * Math.exp(0.35 * z - 0.06) * S.linger * (1 + R.comfort * amb[j]));
      if (via[i] !== null) { const wires = handoffs.get(via[i]); if (wires) for (const c of wires) if (c[0] === j) res.cable[c[2]] += W; }   // bara de som kom in räknas
      occ[j] += W; life[cell[j]] += W;
      arrive[i] = t; spanEnd[i] = t + stay / 60;
      later(t + stay / 60, i, 2);
    } else {
      // ── går därifrån ──
      const a = arrive[i], hrs = t - a, with_ = occ[j] - W;
      occ[j] -= W; life[cell[j]] -= W;
      if (record) stays.push(a, t, i, j);
      count[i]++;
      for (let n = 0; n < N; n++) if (match[j * N + n] > 0.4) got[i] |= 1 << n;
      res.visits[j] += W; res.byHour[j * 24 + (Math.floor(a) % 24)] += W;
      let money = m.spend * m.price * W * (pop.seg[i] === 0 ? 0.6 : 1);
      if (mods[j]) for (const [srcs, amt] of mods[j]) if (amt < 0) { let f = 0; for (const x of srcs) f = Math.max(f, occ[x] / cap[x]); money *= 1 - 0.15 * Math.min(1.5, -amt) * (1 - Math.min(1, f * 1.6)); }   // att locka när det är tomt betyder rabatt
      res.sales[j] += money;
      if (core[j]) {
        if (!seen[i]) { seen[i] = 1; res.visitors += W; }
        res.hours += hrs * W; res.revenue += money;
        if (with_ >= 4) res.together += hrs * W * m.social * Math.min(1, with_ / 12);
        for (let s = slotOf(a); s <= slotOf(t - 0.001); s++) res.presence[s] += W;
        if (t > 19 && !late[i]) { late[i] = 1; res.evening += W; }
        const mid = (a + t) / 2, band = mid < 11 ? 0 : mid < 14 ? 1 : mid < 17.5 ? 2 : mid < 20 ? 3 : 4;
        res.segBand[pop.seg[i] * 5 + band] += hrs * W;
      }
      const spent = ((t - began[i]) * 60) / S.budget;
      if (count[i] >= 7) { home(i, t, m.node); continue; }
      const goal = lot[i] >= 0 ? M.lots[lot[i]].node : pop.mode[i] === HOME ? pop.node[i] : -1;
      look(i, t, m.node, -1, goal, j);
      const stop = (M.chain ?? 0.2) + 1.9 * spent * spent + 0.25 * count[i];
      if (best >= 0 && rand(seedOf + i, 6000 + step[i]) < sig(1.0 * (L + 1.2) - stop)) go(i, t, m.node, best, j);
      else home(i, t, m.node);
    }
  }
  if (record) { res.legs = Float32Array.from(legs); res.stays = Float32Array.from(stays); }
  return res;
}
export { SLOTS, T0 };

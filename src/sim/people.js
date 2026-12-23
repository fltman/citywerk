// Människorna. Varje simulerad person står för flera riktiga och har grupp, hem eller ingång,
// tidsbudget och ett par tillfällen om dagen då det finns lust eller behov av något.
import { DAYS, NEEDS } from '../city/kinds.js';

// beta: hur mycket en gångminut kostar. price: priskänslighet. night: hur mycket mörker och tomhet skrämmer.
// budget: minuter en tur får ta. times: när på dygnet lusten kommer (timme: vikt), per dagstyp.
export const SEGMENTS = [
  { id: 'unga', label: 'Unga', color: [0.35, 0.95, 1.0], beta: 0.13, price: 1.6, night: 0.7, budget: 110, linger: 1.25, needs: { mat: 0.07, ata: 0.09, fika: 0.1, prylar: 0.17, arende: 0.03, kultur: 0.1, rorelse: 0.13, lek: 0.01, hang: 0.3 },
    rate: [1.25, 1.35, 1.4, 1.2], times: [{ 12: 0.5, 15: 1.2, 16: 1.6, 18: 1.5, 20: 1.3, 22: 0.5 }, { 12: 0.4, 15: 1.2, 17: 1.4, 19: 1.7, 21: 1.7, 23: 0.8 }, { 11: 0.4, 13: 1.2, 16: 1.5, 19: 1.6, 21: 1.6, 23: 0.8 }, { 12: 0.6, 14: 1.4, 17: 1.4, 20: 0.9, 22: 0.3 }] },
  { id: 'vuxna', label: 'Vuxna', color: [1.0, 0.78, 0.36], beta: 0.15, price: 1.0, night: 0.6, budget: 75, linger: 1, needs: { mat: 0.345, ata: 0.065, fika: 0.055, prylar: 0.15, arende: 0.145, kultur: 0.06, rorelse: 0.1, lek: 0, hang: 0.08 },
    rate: [0.85, 0.98, 1.6, 1.25], times: [{ 9: 0.4, 12: 0.7, 15: 1.2, 17: 1.3, 18.5: 0.9, 20: 0.7, 22: 0.4 }, { 10: 0.4, 13: 0.8, 15.5: 1.5, 17.5: 1.2, 20: 0.9, 22: 0.6, 24: 0.2 }, { 9: 0.4, 11: 1.4, 14: 1.5, 17: 1.0, 20: 1.0, 22: 0.6 }, { 10: 0.6, 12: 1.4, 15: 1.4, 18: 0.7, 20: 0.4 }] },
  { id: 'familjer', label: 'Familjer', color: [1.0, 0.45, 0.62], beta: 0.18, price: 1.15, night: 0.7, budget: 95, linger: 1.1, needs: { mat: 0.3, ata: 0.05, fika: 0.065, prylar: 0.15, arende: 0.11, kultur: 0.085, rorelse: 0.07, lek: 0.16, hang: 0.05 },
    rate: [0.9, 0.95, 1.8, 1.45], times: [{ 9.5: 0.7, 11: 0.5, 15: 1.5, 16.5: 1.6, 18: 0.7, 20: 0.2 }, { 10: 0.6, 15: 1.1, 17: 1.6, 19: 0.8, 20.5: 0.2 }, { 9: 0.5, 10.5: 1.6, 13: 1.5, 16: 1.0, 18: 0.6, 20: 0.2 }, { 9.5: 0.6, 11: 1.6, 14: 1.6, 16: 0.9, 18: 0.4 }] },
  { id: 'seniorer', label: 'Seniorer', color: [0.68, 1.0, 0.5], beta: 0.23, price: 1.1, night: 1.5, budget: 90, linger: 1.25, needs: { mat: 0.28, ata: 0.045, fika: 0.1, prylar: 0.12, arende: 0.205, kultur: 0.1, rorelse: 0.05, lek: 0, hang: 0.1 },
    rate: [1.25, 1.2, 0.9, 0.75], times: [{ 8: 0.3, 10: 1.6, 12: 1.4, 14: 1.3, 16: 0.7, 18: 0.4, 20: 0.15 }, { 8: 0.3, 10: 1.6, 12: 1.4, 14: 1.3, 16: 0.7, 18: 0.4, 20: 0.15 }, { 9: 0.5, 11: 1.5, 13: 1.3, 15: 0.8, 18: 0.3 }, { 10: 0.6, 12: 1.4, 14: 1.2, 17: 0.4 }] },
  { id: 'jobbar', label: 'Jobbar här', color: [0.72, 0.62, 1.0], beta: 0.2, price: 1.0, night: 0.5, budget: 50, linger: 0.85, needs: { mat: 0.22, ata: 0.26, fika: 0.11, prylar: 0.15, arende: 0.16, kultur: 0.02, rorelse: 0.06, lek: 0, hang: 0.02 },
    rate: [1.1, 1.1, 0, 0], times: [{ 11.2: 0.8, 12: 2.2, 13: 0.9, 16.5: 1.0, 17.5: 0.6 }, { 11.2: 0.8, 12: 2.2, 13: 0.9, 16: 1.1, 17: 0.8 }, { 12: 1 }, { 12: 1 }] },
];
for (const s of SEGMENTS) s.mix = NEEDS.map((n) => s.needs[n]);

// När på dygnet varje behov är som störst
const CURVES = {
  mat: { 7: 0.3, 10: 0.8, 14: 0.8, 17: 1.6, 19: 1.2, 21: 0.6, 23: 0.1 }, ata: { 9: 0.1, 11.5: 1.6, 13: 1.6, 14.5: 0.5, 17: 1.2, 19: 1.8, 21: 0.9, 23: 0.4 },
  fika: { 7: 0.8, 10: 1.4, 12: 0.8, 14.5: 1.6, 17: 0.7, 20: 0.35, 23: 0.1 }, prylar: { 9: 0.2, 11: 1, 15: 1.4, 18: 1.1, 20: 0.4, 22: 0.05 },
  arende: { 8: 0.8, 10: 1.4, 13: 1.2, 16: 1.2, 18: 0.8, 20: 0.3, 22: 0.05 }, kultur: { 9: 0.3, 12: 0.8, 15: 1, 18: 1.5, 20: 1.6, 22: 0.6 },
  rorelse: { 6: 1, 8: 0.9, 12: 0.7, 16: 1.2, 18: 1.7, 20: 1, 22: 0.2 }, lek: { 8: 0.4, 10: 1.5, 13: 1, 16: 1.6, 18: 0.8, 20: 0.1 }, hang: { 9: 0.4, 12: 0.7, 15: 1.2, 18: 1.4, 21: 1.6, 23.5: 0.9 },
};
export function curve(points, h) {
  const xs = Object.keys(points).map(Number).sort((a, b) => a - b);
  if (h <= xs[0]) return points[xs[0]] * Math.max(0, 1 - (xs[0] - h) / 1.5);
  if (h >= xs.at(-1)) return points[xs.at(-1)] * Math.max(0, 1 - (h - xs.at(-1)) / 1.5);
  const i = xs.findIndex((x) => x > h), a = xs[i - 1], b = xs[i];
  return points[a] + ((points[b] - points[a]) * (h - a)) / (b - a);
}
const SLOT = 0.25, HOURS = Array.from({ length: 92 }, (_, i) => 5 + i * SLOT);   // 05–28
const needAt = NEEDS.map((n) => Float32Array.from(HOURS, (h) => curve(CURVES[n], h)));
export const wants = SEGMENTS.map((s) => HOURS.map((_, i) => { const w = s.mix.map((m, n) => m * needAt[n][i]), sum = w.reduce((a, b) => a + b, 0) || 1; let c = 0; return Float32Array.from(w, (v) => (c += v / sum)); }));
const cdf = SEGMENTS.map((s) => DAYS.map((_, d) => { const w = HOURS.map((h) => curve(s.times[d], h)); let c = 0; const sum = w.reduce((a, b) => a + b, 0) || 1; return Float32Array.from(w, (v) => (c += v / sum)); }));

export const hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
export const rand = (a, b) => hash(a, b) / 4294967296;
const pick = (c, u) => { let i = 0; while (i < c.length - 1 && c[i] < u) i++; return i; };

export const DEFAULT_PROFILE = { ages: { unga: 0.11, vuxna: 0.42, familjer: 0.27, seniorer: 0.2 }, workers: 2500, outside: 24000, arrive: { station: 0.5, buss: 0.2, bil: 0.3 }, visitors: null, core: 330, fee: 15, commute: 0.5 };

const doors = new WeakMap();   // närmaste nod till varje hus, räknas en gång
export const HOME = 0, PASS = 1, GATE = 2, CAR = 3;

// Saknas en siffra räknas de boende ur husens yta: 80 % är bostad och var och en har 42 m²
export const residentsOf = (city, profile) => profile.residents ?? Math.round((city.buildings.reduce((s, b) => s + Math.max(0, b.home), 0) * 0.8) / 42);

// Befolkningen dras en gång per slumpfrö och är sedan densamma för alla patchar
export function populate(city, profile, { seed = 1, size = 5200 } = {}) {
  const homes = city.buildings.map((b, i) => [i, b.home]).filter((h) => h[1] > 0);
  const floor = homes.reduce((s, h) => s + h[1], 0) || 1;
  const residents = residentsOf(city, profile);
  const total = residents + profile.workers + profile.outside, weight = total / size;
  const nR = Math.round(residents / weight), nW = Math.round(profile.workers / weight);
  let c = 0;
  const cum = homes.map((h) => (c += h[1] / floor));
  if (!doors.has(city)) doors.set(city, new Map());
  const nodeOfHome = doors.get(city);
  const door = (i) => { if (!nodeOfHome.has(i)) { const p = city.buildings[i].p; let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } x /= p.length; y /= p.length; let best = 0, d = 1e9; city.nodes.forEach((q, k) => { const e = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (e < d) { d = e; best = k; } }); nodeOfHome.set(i, best); } return nodeOfHome.get(i); };
  const gates = { station: city.modules.filter((m) => m.kind === 'station'), buss: city.modules.filter((m) => m.kind === 'buss') };
  if (!gates.station.length) gates.station = gates.buss;
  if (!gates.buss.length) gates.buss = gates.station;
  const schools = city.modules.filter((m) => m.kind === 'skola'), jobs = city.modules.filter((m) => !['station', 'buss', 'parkering', 'lekplats', 'park', 'tom'].includes(m.kind) && Math.hypot(m.x, m.y) < profile.core * 1.4);
  const ages = Object.values(profile.ages), ageSum = ages.reduce((a, b) => a + b, 0);
  const seg = new Uint8Array(size), node = new Int32Array(size), mode = new Uint8Array(size), gate = new Int32Array(size).fill(-1), school = new Int32Array(size).fill(-1), commutes = new Uint8Array(size);
  // stationen dras mest på av den största entrén, bussar av knutpunkten närmast mitten
  const pickGate = (list, u) => { if (!list.length) return -1; const w = list.map((g) => 1 / (60 + Math.hypot(g.x, g.y))), s = w.reduce((a, b) => a + b, 0); let k = 0, q = 0; while (k < list.length - 1 && (q += w[k] / s) < u) k++; return list[k].node; };
  for (let i = 0; i < size; i++) {
    const u = (k) => rand(seed * 7919 + i, 1000 + k), local = i < nR, worker = !local && i < nR + nW;
    let s = 0, q = u(0) * ageSum;
    while (s < 3 && (q -= ages[s]) > 0) s++;
    seg[i] = worker ? 4 : s;
    gate[i] = pickGate(u(1) < profile.arrive.buss / (profile.arrive.buss + profile.arrive.station || 1) ? gates.buss : gates.station, u(2));
    if (local) { const h = homes[pick(cum, u(3))]; node[i] = h ? door(h[0]) : gate[i]; mode[i] = HOME; commutes[i] = (s === 1 || s === 2) && u(4) < profile.commute ? 1 : 0; if (s === 0 && schools.length) school[i] = schools[Math.floor(u(5) * schools.length)].node; }
    else if (worker) { const j = jobs.length ? jobs[Math.floor(u(3) * jobs.length)] : null; node[i] = j ? j.node : gate[i]; mode[i] = PASS; }
    else { const car = u(3) < profile.arrive.bil; mode[i] = car ? CAR : GATE; node[i] = gate[i]; }
  }
  // tillfällena: när, vad, för varje dagstyp
  const plans = DAYS.map((_, d) => {
    const ev = [];
    for (let i = 0; i < size; i++) {
      const s = SEGMENTS[seg[i]], u = (k) => rand(seed * 104729 + i, 40 + d * 97 + k);
      let n = Math.floor(s.rate[d] + u(0));
      for (let k = 0; k < n; k++) {
        const slot = pick(cdf[seg[i]][d], u(1 + k * 3)), t = 5 + (slot + u(2 + k * 3)) * SLOT;
        ev.push([t, i, pick(wants[seg[i]][slot], u(3 + k * 3)), 0]);
      }
      if (d < 2 && commutes[i]) { ev.push([6.6 + 2.2 * (u(20) + u(21)) / 2, i, -1, 1]); ev.push([15.0 + 3.8 * (u(22) + u(23)) / 2 - d * 0.6, i, -1, 2]); }
      if (d < 2 && school[i] >= 0) ev.push([14.4 + 1.6 * u(24) - d * 0.5, i, -1, 3]);
    }
    return ev.sort((a, b) => a[0] - b[0]);
  });
  return { size, weight, residents, seg, node, mode, gate, school, plans, seed };
}

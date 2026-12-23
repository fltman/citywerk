// Allt som behövs för att köra en patch: befolkning, kalibrering, veckan, åren och domen.
import { DAY_WEIGHT, NEEDS } from '../city/kinds.js';
import { District } from '../city/district.js';
import { emptyPatch, resolve } from '../patch/patch.js';
import { compile, runDay } from './day.js';
import { DEFAULT_PROFILE, populate, rand, residentsOf } from './people.js';

// Så stor del av varje grupp som kommer till centrum en vardag. Modellens värden för Vällingby, kalibrerade mot
// ägarens besökstal; ingen har mätt fördelningen.
export const SHARE = { home: 0.18, work: 0.72, away: 0.29 };

export const METERS = [
  { id: 'visitors', label: 'Besökare', unit: 'per dag', what: 'Så många olika personer som besöker centrum en dag' },
  { id: 'hours', label: 'Vistelse', unit: 'timmar', what: 'All tid som människor tillbringar i centrum en dag' },
  { id: 'together', label: 'Tillsammans', unit: 'timmar', what: 'Tid på ställen där man är med andra, inte bara bland dem' },
  { id: 'evening', label: 'Kväll', unit: 'personer', what: 'Så många som är kvar eller kommer efter klockan 19' },
  { id: 'revenue', label: 'Omsättning', unit: 'kr', what: 'Vad som köps i centrum en dag' },
];

export class Model {
  constructor(city, profile = {}) {
    this.city = city;
    this.profile = { ...DEFAULT_PROFILE, ...profile, ages: { ...DEFAULT_PROFILE.ages, ...profile.ages }, arrive: { ...DEFAULT_PROFILE.arrive, ...profile.arrive } };
    // Ett stort köpcentrum uppger gärna 300 000 i upptagningsområdet, men de flesta av dem har det aldrig som
    // alternativ. Simulera så många att andelen som kommer en vardag blir som i Vällingby (SHARE).
    const p = this.profile, seats = residentsOf(city, p);
    this.catchment = p.outside;
    if (p.visitors) p.outside = Math.round(Math.min(p.outside, Math.max(0, p.visitors - seats * SHARE.home - p.workers * SHARE.work) / SHARE.away));
    this.size = p.size ?? Math.round(Math.max(5200, Math.min(9000, (seats + p.workers + p.outside) / 13)));
    this.district = new District(city);
    this.district.mid = this.district.nearest(0, 0);
    this.pops = new Map();
    this.u0 = this.profile.u0 ?? null;
    this.chain = this.profile.chain ?? null;
  }
  pop(seed) { if (!this.pops.has(seed)) this.pops.set(seed, populate(this.city, this.profile, { seed, size: this.size })); return this.pops.get(seed); }

  // Hittar hur svårt det är att locka hit folk, så att platsen som den är får rätt antal besökare
  // och ett lagom antal stopp per besök
  calibrate() {
    this.full ??= compile(this.district, resolve(this.city, emptyPatch(), this.profile), this.profile).full;
    if (this.u0 !== null && this.chain !== null) return this;
    const want = this.profile.visitors ?? Math.round(this.pop(1).residents * SHARE.home + this.profile.workers * SHARE.work + this.profile.outside * SHARE.away), stops = this.profile.stops ?? 2.1;
    const base = resolve(this.city, emptyPatch(), this.profile);
    this.chain ??= 0.6;
    let near = null;
    for (let round = 0; round < 3; round++) {
      let lo = near === null ? -4 : near - 0.5, hi = near === null ? 6 : near + 0.5;
      for (let k = 0; k < (round ? 6 : 8); k++) { const mid = (lo + hi) / 2, M = compile(this.district, base, this.profile, { u0: mid }); M.chain = this.chain; if (runDay(M, this.pop(1), 0).visitors > want) lo = mid; else hi = mid; }
      this.u0 = near = (lo + hi) / 2;
      let a = round ? this.chain - 0.6 : -3, b = round ? this.chain + 0.6 : 6;
      for (let k = 0; k < (round ? 5 : 7); k++) { const mid = (a + b) / 2, M = compile(this.district, base, this.profile, { u0: this.u0 }); M.chain = mid; const r = runDay(M, this.pop(1), 0); if (r.stops / r.trips > stops) a = mid; else b = mid; }
      this.chain = (a + b) / 2;
    }
    return this;
  }

  compile(patch, opts = {}) {
    const r = resolve(this.city, patch, this.profile);
    const M = compile(this.district, r, this.profile, { u0: this.u0, full: this.full, ...opts });
    M.chain = this.chain;
    return M;
  }

  day(patch, day, { seed = 1, record = false, ...opts } = {}) { this.calibrate(); const M = this.compile(patch, opts); return { M, res: runDay(M, this.pop(seed), day, { record }) }; }

  // En vecka som ett medeldygn: vardagen väger fyra gånger, övriga dagar en
  week(patch, { seeds = [1], days = [0, 1, 2, 3], ...opts } = {}) {
    this.calibrate();
    const M = this.compile(patch, opts), sum = days.reduce((s, d) => s + DAY_WEIGHT[d], 0);
    const runs = seeds.map((seed) => { const out = { segBand: new Float64Array(25), closed: new Float64Array(NEEDS.length * 24), fear: new Float64Array(NEEDS.length * 24), sales: new Float64Array(M.V), visits: new Float64Array(M.V), cable: new Float64Array(M.live.length) }; for (const m of METERS) out[m.id] = 0; for (const d of days) { const r = runDay(M, this.pop(seed), d), w = DAY_WEIGHT[d] / sum; for (const m of METERS) out[m.id] += r[m.id] * w; for (const k of ['segBand', 'closed', 'fear', 'sales', 'visits', 'cable']) r[k].forEach((v, i) => { out[k][i] += v * w; }); } return out; });
    return { M, runs, cost: weekCost(M, this) };
  }
}

// Vad patchen kostar att driva per dag utöver idag: öppna timmar i nya och ändrade moduler (antagna priser)
export function weekCost(M, model) {
  const base = new Map(resolve(model.city, emptyPatch(), model.profile).modules.map((m) => [m.id, m]));
  const hours = (m) => m.hours.reduce((s, h, d) => s + (h ? h[1] - h[0] : 0) * DAY_WEIGHT[d], 0) / 7;
  let c = 0;
  for (const m of M.resolved.modules) {
    if (!m.k || m.k.family === 'trafik' || m.k.clock) continue;
    const old = base.get(m.id);
    const gate = M.live.filter((x) => x.ap === 'oppet' && x.b === m.id).map((x) => M.resolved.modules.find((q) => q.id === x.a));
    let h = m.off ? 0 : hours(m);
    for (const g of gate) h = Math.max(h, m.hours.reduce((s, a, d) => { const b = g.hours[d]; const lo = Math.min(a?.[0] ?? 99, b?.[0] ?? 99), hi = Math.max(a?.[1] ?? 0, b?.[1] ?? 0); return s + (hi > lo ? hi - lo : 0) * DAY_WEIGHT[d]; }, 0) / 7);
    const scale = !m.k.drag ? 1 : old ? Math.max(1, m.drag / old.drag) : Math.sqrt(Math.max(0.3, m.drag / m.k.drag));
    c += m.cost * (h * scale - (old && !old.off ? hours(old) : 0));
  }
  for (const x of M.live) c += x.ap === 'ut' ? 250 : x.ap === 'trangsel' ? 300 * Math.abs(x.amt) : 0;   // någon måste sköta det också
  return c;
}

// ── åren ──
// Varje kvartal: räkna veckan, låt kassorna fyllas eller tömmas, stäng dem som tar slut. En tom lokal
// drar ner grannarna, färre ärenden på samma ställe drar ner alla, och vanan att åka hit nöts eller växer.
export function* years(model, patch, { quarters = 40, seed = 3, drift = 0.008 } = {}) {
  model.calibrate();
  const start = model.week(emptyPatch(), { seeds: [seed], days: [0, 2] }), norm = new Map(start.M.list.map((m, j) => [m.id, start.runs[0].sales[j]]));
  const ref = start.runs[0].visitors, cash = new Map(), flow = new Map(), closed = new Map();
  let rep = 1;
  for (let q = 0; q < quarters; q++) {
    const now = structuredClone(patch);
    for (const id of closed.keys()) now.set[id] = { ...now.set[id], off: true };
    now.world = { ...now.world, rival: (now.world.rival ?? 0) + drift * q };
    const { M, runs: [r] } = model.week(now, { seeds: [seed], days: [0, 2], reputation: rep });
    const events = [];
    const totals = new Map();
    M.list.forEach((m, j) => { const id = m.parent ?? m.id; const t = totals.get(id) ?? { m, got: 0, was: 0 }; t.got += r.sales[j]; t.was += norm.get(m.id) ?? 0; totals.set(id, t); });
    for (const [id, { m, got, was }] of totals) {
      if (!m.spend || (!M.core[M.list.findIndex((x) => (x.parent ?? x.id) === id)])) continue;
      // Vad de behöver för att gå runt vet vi inte: antaget 75–103 % av dagens försäljning, olika för var och
      // en, och hyran följer efter en bit när folk uteblir
      const added = !norm.has(id) && !norm.has(`${id}:0`), hours = m.hours.reduce((s, h, d) => s + (h ? h[1] - h[0] : 0) * [4, 1, 1, 1][d], 0) / 7;
      // få simulerade kunder ger brus: luta mot hela centrumets utveckling och jämna ut över kvartalen
      const k0 = 25 * model.pop(seed).weight * m.spend, raw = (got + k0 * (r.visitors / ref)) / 1, sm = (flow.get(id) ?? raw) * 0.6 + raw * 0.4;
      flow.set(id, sm);
      const need = added ? m.cost * hours * 0.75 : (was + k0) * (0.75 + 0.28 * rand(m.hash, 11)) * (0.55 + 0.45 * Math.min(1, rep));
      const c = Math.min(2.5, (cash.get(id) ?? 1) + Math.max(-0.4, Math.min(0.3, ((added ? got : sm) / Math.max(1, need) - 1) * 0.8)));
      cash.set(id, c);
      if (c <= 0) { closed.set(id, q); events.push({ id, name: m.name, what: 'stänger' }); }
    }
    // En tom lokal hyrs ut igen om det rör sig tillräckligt med folk
    for (const [id, when] of closed) if (q - when > 2 && rand(q * 131 + 7, id.length * 17 + when) < Math.max(0, 0.3 * (r.visitors / ref - 0.6))) { closed.delete(id); cash.set(id, 1); events.push({ id, what: 'öppnar igen' }); }
    rep += 0.22 * (r.visitors / ref - rep);
    yield { q, visitors: r.visitors, hours: r.hours, revenue: r.revenue, evening: r.evening, together: r.together, closed: [...closed.keys()], cash: Object.fromEntries(cash), events, rep };
  }
}

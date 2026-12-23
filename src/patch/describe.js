// En patch som drag, och varje drag i klartext. Samma ord i listan, i upptäckaren och till assistenten.
import { DAY_SHORT, KINDS, clock, kr } from '../city/kinds.js';
import { PARAMS, WEATHER, WORLD, emptyPatch, resolve } from './patch.js';

const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
export const monthName = (m) => MONTHS[m - 1];
const span = (h) => (h ? `${clock(h[0])}–${clock(h[1])}` : 'stängt');

export function hoursText(hours) {
  const out = [];
  hours.forEach((h, d) => { const s = span(h), last = out.at(-1); if (last && last.s === s) last.to = d; else out.push({ s, from: d, to: d }); });
  return out.length === 1 ? (hours[0] ? `alla dagar ${out[0].s}` : 'stängt') : out.filter((o) => o.s !== 'stängt').map((o) => `${DAY_SHORT[o.from]}${o.to > o.from ? `–${DAY_SHORT[o.to]}` : ''} ${o.s}`).join(', ');
}

export function near(city, x, y, skip) {
  let best = null, d = 1e9;
  for (const m of city.modules) { if (!m.name || m.id === skip || ['tom', 'buss', 'lekplats', 'frisor', 'vard'].includes(m.kind) || /^Parkering$/.test(m.name)) continue; const e = Math.hypot(m.x - x, m.y - y) * (['bio', 'bibliotek', 'station', 'livs', 'varuhus', 'kultur'].includes(m.kind) ? 0.6 : 1); if (e < d) { d = e; best = m; } }
  return best?.name ?? 'mitten';
}

// Varje drag kan tas bort för sig: { key, text, short, without(patch) }
export function movesOf(city, patch, profile = {}) {
  const base = new Map(resolve(city, emptyPatch(), profile).modules.map((m) => [m.id, m])), now = new Map(resolve(city, patch, profile).modules.map((m) => [m.id, m])), out = [];
  const name = (id) => now.get(id)?.name ?? id;
  const drop = (f) => (p) => { const q = structuredClone(p); f(q); return q; };
  for (const m of patch.add) {
    const k = KINDS[m.kind], r = now.get(m.id);
    out.push({ key: `add:${m.id}`, id: m.id, kind: 'add', short: m.name ?? k.label, text: k.clock ? 'Skymningen som signal' : `Ny: ${m.name} vid ${near(city, m.x, m.y)}, ${m.steps ? m.steps.map((s) => KINDS[s].label.toLowerCase()).join(' → ') : hoursText(r.hours)}`, without: drop((p) => { p.add = p.add.filter((a) => a.id !== m.id); p.cables = p.cables.filter((c) => c.a !== m.id && c.b !== m.id); delete p.set[m.id]; }) });
  }
  for (const [id, change] of Object.entries(patch.set)) {
    const b = base.get(id) ?? (patch.add.some((a) => a.id === id) ? { ...now.get(id), hours: KINDS[now.get(id).kind].hours } : null); if (!b) continue;
    for (const [key, v] of Object.entries(change)) {
      const text = key === 'off' ? (v ? `${name(id)} stänger` : `${name(id)} öppnar igen`) : key === 'hours' ? `${name(id)} har öppet ${hoursText(v.map((h, d) => (JSON.stringify(h) === JSON.stringify(b.hours[d]) ? undefined : h)).some((h) => h === undefined) ? v : v)}` : key === 'fee' ? `${name(id)} kostar ${Math.round(v)} kr/h` : key === 'steps' ? `${name(id)}: ${v.map((s) => KINDS[s].label.toLowerCase()).join(' → ')}` : `${name(id)}: ${PARAMS[key]?.label.toLowerCase() ?? key} ${key === 'dwell' ? `${Math.round(v)} min` : key === 'cap' ? Math.round(v) : `×${(v / (b[key] || 1)).toFixed(1).replace('.', ',')}`}`;
      out.push({ key: `set:${id}:${key}`, id, kind: 'set', short: name(id), text, without: drop((p) => { delete p.set[id][key]; if (!Object.keys(p.set[id]).length) delete p.set[id]; }) });
    }
  }
  for (const c of patch.cables) {
    const a = name(c.a), b = name(c.b);
    const text = c.ap === 'ut' ? `De som lämnar ${a} bjuds in till ${b}` : c.ap === 'oppet' ? `${b} håller öppet så länge ${a} är igång` : c.a === c.b ? (c.amt < 0 ? `${a} lockar mer när det är tomt` : `${a} lockar mer ju fler som är där`) : c.amt < 0 ? `${b} lockar mer när ${a} är tomt` : `${b} lockar mer när ${a} är fullt`;
    out.push({ key: `cable:${c.id}`, id: c.b, cable: c, kind: 'cable', short: `${a} → ${b}`, text, without: drop((p) => { p.cables = p.cables.filter((x) => x.id !== c.id); }) });
  }
  for (const [key, v] of Object.entries(patch.world)) { if (v === (profile.world?.[key] ?? WORLD[key])) continue; out.push({ key: `world:${key}`, kind: 'world', short: key, text: key === 'month' ? `Månad: ${monthName(v)}` : key === 'weather' ? `Väder: ${WEATHER[v].toLowerCase()}` : key === 'parking' ? `All parkering ${Math.round(v)} kr/h` : `Konkurrensen utifrån ${v > 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}`, without: drop((p) => { delete p.world[key]; }) }); }
  return out;
}

export function titleOf(city, patch) {
  const m = movesOf(city, patch).filter((x) => x.kind !== 'world'), adds = m.filter((x) => x.kind === 'add' && !/Skymning/.test(x.short)), wires = m.filter((x) => x.kind === 'cable');
  if (!m.length) return 'Som det är';
  if (adds.length >= 2) return `${adds[0].short} + ${adds[1].short.toLowerCase()}`;
  if (adds.length) { const a = patch.add.find((q) => q.id === adds[0].id), w = wires.find((q) => q.cable.a === a.id || q.cable.b === a.id); return w ? `${a.name} ↔ ${(w.cable.a === a.id ? w.short.split(' → ')[1] : w.short.split(' → ')[0])}` : `${a.name} vid ${near(city, a.x, a.y)}`; }
  if (wires.length) return wires[0].short;
  return m[0].text.length < 40 ? m[0].text : m[0].short;
}
export { kr };

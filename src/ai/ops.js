// Assistentens drag och idéerna i data/districts/*/ideas.json: samma språk, en funktion som provar varje drag.
import { KINDS, SHIFT_KINDS } from '../city/kinds.js';
import { FITS, PARAMS, clonePatch, newId, resolve } from '../patch/patch.js';

const clip = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v) => typeof v === 'number' && Number.isFinite(v);
// "9-21", null eller [9, 21]; en tid gäller alla dagar, fyra gäller VA FR LÖ SÖ
export function hoursOf(h, was) {
  const one = (v) => { if (v === null || v === 'stängt') return null; if (typeof v === 'string') { const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/.exec(v); if (!m) throw new Error(`Förstår inte tiden "${v}". Skriv till exempel "9-21".`); v = [+m[1] + (+m[2] || 0) / 60, +m[3] + (+m[4] || 0) / 60]; } if (!Array.isArray(v) || v.length !== 2 || !v.every(num)) throw new Error('En öppettid är "9-21", [9, 21] eller null'); let [a, b] = v; if (b <= a) b += 24; if (a < 0 || a >= 24 || b > 29 || b - a < 0.5) throw new Error(`Öppettiden ${a}–${b} går inte`); return [a, b]; };
  if (Array.isArray(h) && h.length === 4) return h.map((v, i) => (v === 'samma' ? was?.[i] ?? null : one(v)));
  const o = one(h); return [0, 1, 2, 3].map(() => (o ? [...o] : null));
}
function house(city, x, y) { let best = -1, d = 40; city.buildings.forEach((b, i) => { for (const q of b.p) { const e = Math.hypot(q[0] - x, q[1] - y); if (e < d) { d = e; best = i; } } }); return best; }

export function applyOps({ city, district, profile }, from, ops, refs = new Map()) {
  let patch = clonePatch(from); const errors = [], done = [];
  if (!Array.isArray(ops)) return { patch, done, errors: ['ops ska vara en lista'] };
  ops.forEach((o, i) => {
    const next = clonePatch(patch);
    try {
      const mods = new Map(resolve(city, next, profile).modules.filter((m) => m.k).map((m) => [m.id, m])), id = (r) => { const q = refs.get(r) ?? r; if (!mods.has(q)) throw new Error(`Det finns ingen modul "${r}"`); return q; };
      const knobs = (o, was) => { const s = {}; for (const k of ['drag', 'price', 'cap', 'dwell']) if (o[k] !== undefined) { if (!num(o[k])) throw new Error(`${k} ska vara ett tal`); s[k] = clip(o[k], PARAMS[k].min, PARAMS[k].max); } if (o.fee !== undefined) s.fee = clip(+o.fee || 0, 0, 60); if (o.hours !== undefined) s.hours = hoursOf(o.hours, was); if (o.steps !== undefined) { if (!Array.isArray(o.steps) || o.steps.length !== 4 || o.steps.some((q) => !SHIFT_KINDS.includes(q))) throw new Error(`steps är fyra av ${SHIFT_KINDS.join(', ')}`); s.steps = [...o.steps]; } return s; };
      if (o.op === 'add') {
        const k = KINDS[o.kind]; if (!k || ['station', 'buss', 'parkering'].includes(o.kind)) throw new Error(`Kan inte ställa dit "${o.kind}"`);
        const at = o.near ? mods.get(id(o.near)) : num(o.x) && num(o.y) ? o : { x: 0, y: 0 }, x = Math.round(at.x + (o.near ? 6 : 0)), y = Math.round(at.y - (o.near ? 6 : 0)), m = { id: newId(o.kind), kind: o.kind, name: String(o.name ?? k.label).slice(0, 48), x, y, node: district.nearest(x, y), house: k.add === 'torg' ? -1 : o.near && at.house >= 0 ? at.house : house(city, x, y), ...knobs(o, k.hours) };
        if (k.steps && !m.steps) m.steps = [...k.steps]; next.add.push(m); if (o.ref) refs.set(o.ref, m.id); done.push(`${m.name} heter ${m.id}`);
      } else if (o.op === 'set') {
        const q = id(o.id), s = knobs(o, mods.get(q).hours); if (o.off !== undefined) s.off = !!o.off; if (!Object.keys(s).length) throw new Error('Inget att ändra');
        const a = next.add.find((m) => m.id === q); if (a) Object.assign(a, s); else next.set[q] = { ...next.set[q], ...s }; done.push(`${mods.get(q).name} ändrad`);
      } else if (o.op === 'cable') {
        const a = id(o.from), b = id(o.to), bp = FITS[o.out]; if (!bp) throw new Error('out är ut, oppet eller trangsel'); if (a === b && o.out !== 'trangsel') throw new Error('Bara tryck kan gå tillbaka till samma modul');
        const t = mods.get(b); if (t.family === 'trafik' || t.k.clock) throw new Error(`${t.name} har inga ingångar`); if (mods.get(a).family === 'trafik' && o.out !== 'ut') throw new Error('Från trafiken går bara ut'); if (mods.get(a).k.clock && o.out !== 'oppet') throw new Error('Från skymningen går bara oppet');
        if (a === b && !(o.amount < 0)) throw new Error('En modul som lockar mer ju fullare den själv är vore gratis lockelse. Använd ett negativt värde.');
        next.cables = next.cables.filter((c) => !(c.a === a && c.b === b && c.ap === o.out)); next.cables.push({ id: newId('k'), a, ap: o.out, b, bp, amt: clip(num(o.amount) ? o.amount : 1, o.out === 'trangsel' ? -2 : 0, 2) }); done.push(`${mods.get(a).name} → ${t.name}`);
      } else if (o.op === 'unplug') { const a = id(o.from), b = id(o.to), n = next.cables.length; next.cables = next.cables.filter((c) => !(c.a === a && c.b === b)); if (n === next.cables.length) throw new Error('Där sitter ingen kabel'); done.push('Kabel urdragen'); }
      else if (o.op === 'remove') { const q = id(o.id); next.add = next.add.filter((m) => m.id !== q); next.cables = next.cables.filter((c) => c.a !== q && c.b !== q); delete next.set[q]; done.push(`${mods.get(q).name} som förut`); }
      else if (o.op === 'world') { if (o.month !== undefined) next.world.month = clip(Math.round(o.month), 1, 12); if (o.weather !== undefined) next.world.weather = clip(Math.round(o.weather), 0, 2); if (o.rival !== undefined) next.world.rival = clip(+o.rival, -1, 1); if (o.parking !== undefined) next.world.parking = clip(+o.parking, 0, 60); done.push('Omvärlden ändrad'); }
      else throw new Error(`Okänt drag "${o.op}"`);
      patch = next;
    } catch (e) { errors.push(`Drag ${i + 1} (${o?.op}): ${e.message}`); }
  });
  return { patch, done, errors };
}

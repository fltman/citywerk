// En patch är skillnaden mot platsen som den är: vridna rattar, nya moduler, kablar och världen runt om.
import { KINDS, SHIFT_AT, FAMILIES } from '../city/kinds.js';
import { sunset } from '../sim/sun.js';

export const WORLD = { month: 10, weather: 0, rival: 0, parking: null };
export const WEATHER = ['Uppehåll', 'Regn', 'Snö'];
export const emptyPatch = () => ({ set: {}, add: [], cables: [], world: {} });
export const clonePatch = (p) => structuredClone(p);

// Tre sorters signal, som i en riktig modulsynt
export const OUTS = { ut: { label: 'UT', signal: 'folk', what: 'De som går härifrån' }, oppet: { label: 'ÖPPET', signal: 'grind', what: 'Hög så länge det är öppet' }, trangsel: { label: 'TRYCK', signal: 'cv', what: 'Hur fullt det är just nu' } };
export const INS = { in: { label: 'IN', signal: 'folk', what: 'Ta emot dem som blir skickade hit' }, tid: { label: 'TID', signal: 'grind', what: 'Håll öppet när grinden är hög' }, drag: { label: 'DRAG', signal: 'cv', what: 'Låt en annan modul styra lockelsen' } };
export const FITS = { ut: 'in', oppet: 'tid', trangsel: 'drag' };
export const SIGNAL = { folk: '#ffb32e', grind: '#ff4b5c', cv: '#a77bff' };

export const PARAMS = {
  drag: { label: 'DRAG', min: 0.2, max: 8, log: true, what: 'Dragningskraft. 1 är en vanlig butik, 5 en stor matbutik.' },
  price: { label: 'PRIS', min: 0.4, max: 2, log: true, what: 'Prisnivå mot dagens.' },
  cap: { label: 'PLATS', min: 4, max: 800, log: true, int: true, what: 'Hur många som ryms samtidigt.' },
  dwell: { label: 'STANNA', min: 3, max: 240, log: true, int: true, what: 'Hur många minuter ett vanligt besök tar.' },
};

const num = (id) => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return h >>> 0; };

// Alla moduler som de står efter patchen
export function resolve(city, patch, profile = {}) {
  const world = { ...WORLD, ...(profile.world ?? {}), ...patch.world };
  const dusk = sunset(city.lat, city.lon, world.month);
  const out = [];
  for (const m of [...city.modules, ...patch.add]) {
    const k = KINDS[m.kind], change = patch.set[m.id] ?? {};
    if (!k) { if (m.kind === 'tom') out.push({ ...m, k: null, label: 'Tom lokal', family: 'trafik', off: true, empty: true, hours: [null, null, null, null] }); continue; }
    const own = profile.modules?.[m.id] ?? {};
    const size = m.size ? Math.min(2.2, Math.max(0.6, Math.sqrt(m.size / 1200))) : 1;
    const get = (key, base) => change[key] ?? own[key] ?? m[key] ?? base;
    const x = {
      id: m.id, name: change.name ?? own.name ?? m.name, kind: m.kind, k, label: k.label, family: k.family, x: m.x, y: m.y, node: m.node, house: m.house ?? -1, added: patch.add.includes(m), hash: num(m.id),
      hours: get('hours', k.hours).map((h) => (h ? [...h] : null)), drag: get('drag', k.drag * (0.8 + ((num(m.id) % 41) / 100))), price: get('price', k.price && k.family === 'trafik' ? 1 : 1),
      cap: get('cap', Math.round(k.cap * size)), dwell: get('dwell', k.dwell), spend: k.spend * (profile.spend ?? 1), social: k.social, comfort: get('comfort', k.comfort), light: get('light', k.light), cost: k.cost, scale: profile.spend ?? 1, off: !!(change.off ?? m.off ?? own.off),
      steps: get('steps', k.steps), changed: Object.keys(change).length > 0,
    };
    if (m.kind === 'parkering') x.fee = change.fee ?? world.parking ?? own.fee ?? profile.fee ?? k.price;
    if (k.clock === 'skymning') x.hours = [0, 1, 2, 3].map(() => [Math.round(dusk * 6) / 6, 24]);
    out.push(x);
  }
  return { modules: out, cables: patch.cables, world, dusk };
}

// En skiftlokal är flera verksamheter i samma rum, en i taget
export function voices(modules) {
  const out = [];
  for (const m of modules) {
    if (!m.steps || m.off) { out.push(m); continue; }
    m.steps.forEach((kind, i) => {
      const k = KINDS[kind];
      const hours = m.hours.map((h) => { if (!h) return null; const a = Math.max(h[0], SHIFT_AT[i]), b = Math.min(h[1], SHIFT_AT[i + 1]); return b - a > 0.25 ? [a, b] : null; });
      out.push({ ...m, id: `${m.id}:${i}`, parent: m.id, hash: num(`${m.id}:${i}`), k, step: kind, hours, drag: m.drag * Math.max(0.5, k.drag / 1.6), dwell: k.dwell, spend: k.spend * m.scale, social: k.social, steps: null, cost: m.cost });
    });
  }
  return out;
}

export const patchSize = (p) => p.add.length + p.cables.length + Object.keys(p.set).length + Object.keys(p.world).length;
export const familyOf = (kind) => FAMILIES[KINDS[kind]?.family] ?? FAMILIES.trafik;
let made = 0;
export const newId = (p) => `${p}-${(Date.now() % 1e7).toString(36)}${(made++).toString(36)}`;
